#!/usr/bin/env node
// Wyatt builder diff check. Run it on every builder worktree before review:
//
//   node check-builder-diff.mjs --worktree <path> --branch <branch> --start <commit id>
//
// <commit id> is the full id of the commit the worktree started from, and <branch> its
// branch, both recorded when the lead created it. Against that commit, not the index,
// it reports:
//   - any change to where the worktree stands: another branch, a detached HEAD, or HEAD
//     moved backwards (blocking),
//   - commits the builder made (blocking: the builder never commits, and a commit hides
//     its changes from `git status` and `git diff --stat`),
//   - anything staged (blocking: the builder never stages),
//   - files hidden from git by assume-unchanged or skip-worktree flags (blocking),
//   - changes inside a submodule or nested repository (blocking: their files escape
//     this check),
//   - every changed, deleted and new file, which the lead then reviews,
//   - any of those, or an ignored file, inside a read-only or forbidden path or one of
//     the files that steer agents and runs (blocking).
//
// It sees only this worktree. Writes outside it are the sandbox's job to stop.
// Exit code 0 means nothing blocking, 1 blocking, 2 the check could not run.

import { GIT } from "./lib/no-cwd-exe.mjs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { loadTrustedSettings, matchesAny } from "./lib/settings.mjs";

/** Files no builder may change, whatever the settings file says. Root and nested. */
export const ALWAYS_FORBIDDEN = [
  "wyatt.settings.json",
  "**/AGENTS.md",
  "**/CLAUDE.md",
  "**/.claude/**",
  "**/.codex/**",
  ".github/**",
  "**/.gitattributes",
  ".gitmodules",
];

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--worktree") args.worktree = argv[++i];
    else if (argv[i] === "--start") args.start = argv[++i];
    else if (argv[i] === "--branch") args.branch = argv[++i];
  }
  if (!args.worktree || !args.start || !args.branch) {
    throw new Error("Usage: node check-builder-diff.mjs --worktree <path> --branch <branch> --start <commit id>");
  }
  return args;
}

/** Split git's -z output. Paths are taken byte for byte: no trimming, no unquoting. */
const records = (text) => text.split("\0").filter((r) => r !== "");

export function checkBuilderDiff({ worktree, start, branch }) {
  const run = (...args) =>
    execFileSync(GIT, ["-C", worktree, "-c", "core.quotePath=false", ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 64 * 1024 * 1024,
    });
  const tryRun = (...args) => {
    try {
      return run(...args);
    } catch {
      return null;
    }
  };
  const { settings } = loadTrustedSettings(worktree);
  const blocking = [];

  if (!/^[0-9a-f]{40}([0-9a-f]{24})?$/i.test(start)) {
    throw new Error(`--start must be the full commit id recorded when the worktree was made, not "${start}".`);
  }
  // Git runs content filters (such as Git LFS) while it compares worktree files, with
  // the lead's rights. Read the attributes first, which runs nothing, and stop if any
  // file uses one.
  const listed = run("ls-files", "-z", "--cached", "--others", "--exclude-standard");
  if (listed) {
    const attrs = execFileSync(GIT, ["-C", worktree, "check-attr", "-z", "--stdin", "filter"], { input: listed, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).split("\0");
    const filtered = [];
    for (let i = 0; i + 2 < attrs.length; i += 3) if (attrs[i + 2] && attrs[i + 2] !== "unspecified" && attrs[i + 2] !== "unset") filtered.push(attrs[i]);
    if (filtered.length) return { startCommit: null, head: null, commits: [], staged: [], files: [], blocking: [`Files use git content filters, which comparing them would run: ${filtered.slice(0, 5).join(", ")}`] };
  }
  const startCommit = run("rev-parse", "--verify", `${start}^{commit}`).trim();
  const head = run("rev-parse", "HEAD").trim();
  const currentBranch = (tryRun("symbolic-ref", "--quiet", "--short", "HEAD") ?? "").trim();
  if (currentBranch !== branch) {
    blocking.push(`The worktree is on ${currentBranch || "a detached HEAD"}, not ${branch}.`);
  }
  const commits = run("rev-list", "--oneline", `${startCommit}..HEAD`).split("\n").filter(Boolean);
  if (commits.length) blocking.push(`The builder made ${commits.length} commit(s): ${commits.join("; ")}`);
  if (!commits.length && head !== startCommit) {
    blocking.push(`HEAD moved from the start commit ${startCommit.slice(0, 12)} to ${head.slice(0, 12)} without new commits.`);
  }

  const staged = records(run("diff", "--cached", "--name-only", "-z", "--ignore-submodules=none"));
  if (staged.length) blocking.push(`The builder staged ${staged.length} file(s): ${staged.join(", ")}`);

  // assume-unchanged shows as a lowercase tag, skip-worktree as S.
  const flagged = records(run("ls-files", "-v", "-z"))
    .filter((r) => /^[a-zS] /.test(r))
    .map((r) => r.slice(2));
  for (const file of flagged) blocking.push(`Hidden from git by an index flag: ${file}`);

  const raw = records(run("diff", "--raw", "--no-renames", "-z", "--ignore-submodules=none", startCommit));
  const files = [];
  for (let i = 0; i + 1 < raw.length; i += 2) {
    const meta = raw[i].split(" ");
    const status = meta[meta.length - 1];
    const file = raw[i + 1];
    files.push({ status, file });
    if (meta[0] === ":160000" || meta[1] === "160000") blocking.push(`A submodule changed: ${file}`);
  }
  for (const file of records(run("ls-files", "--others", "--exclude-standard", "-z"))) {
    files.push({ status: "?", file });
    if (file.endsWith("/")) blocking.push(`A nested repository appeared: ${file}`);
  }

  const agentsFile = settings.paths?.agents_file;
  const guarded = [
    ...ALWAYS_FORBIDDEN,
    ...(agentsFile ? [agentsFile, `**/${path.posix.basename(agentsFile)}`] : []),
    ...(settings.read_only_paths ?? []),
    ...(settings.builder_forbidden_paths ?? []),
  ];
  for (const f of files) {
    if (matchesAny(f.file, guarded)) blocking.push(`Changed a read-only or forbidden path: ${f.file}`);
  }
  // Ignored files never show in the lists above, so look for them inside guarded paths.
  for (const file of records(run("ls-files", "--others", "--ignored", "--exclude-standard", "-z"))) {
    if (matchesAny(file, guarded)) blocking.push(`An ignored file appeared in a read-only or forbidden path: ${file}`);
  }

  return { startCommit, head, commits, staged, files, blocking };
}

const entry = process.argv[1] ? path.basename(process.argv[1]).toLowerCase() : "";
if (entry === "check-builder-diff.mjs") {
  try {
    const result = checkBuilderDiff(parseArgs(process.argv.slice(2)));
    if (result.startCommit) {
      console.log(`Against start commit ${result.startCommit}:`);
      if (result.files.length === 0) console.log("  no changes");
      for (const f of result.files) console.log(`  ${f.status}\t${f.file}`);
    }
    if (result.blocking.length) {
      console.log("\nBLOCKING:");
      for (const b of result.blocking) console.log(`  - ${b}`);
      process.exit(1);
    }
    console.log("\nNothing blocking. Review every file listed above.");
  } catch (error) {
    console.error(error.message);
    process.exit(2);
  }
}
