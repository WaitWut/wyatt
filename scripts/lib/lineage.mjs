// Who wrote the commits on a branch.
//
// A passed verify run says the checks passed. It says nothing about who wrote the code.
// So before a red team, the launcher walks the branch back to main and accounts for
// every commit with its own run records. A commit it cannot account for stops the review.
// Everything here only reads the repository.

import { GIT } from "./no-cwd-exe.mjs";
import { execFileSync, spawnSync } from "node:child_process";
import { matchesAny } from "./settings.mjs";

const git = (cwd, ...args) => execFileSync(GIT, ["-c", "core.quotePath=false", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 256 * 1024 * 1024 });
const isAncestor = (cwd, a, b) => spawnSync(GIT, ["merge-base", "--is-ancestor", a, b], { cwd, stdio: "ignore" }).status === 0;
const treeOf = (cwd, commit) => git(cwd, "rev-parse", `${commit}^{tree}`).trim();

/** Outcomes of a build or correction whose files may be landed. */
export const BUILT = ["completed", "failed", "stopped", "no-verdict"];

/** Text a branch's author controls, made safe to print on one line of the launcher's output. */
export function printable(text, limit = 160) {
  const cut = text.length > limit ? `${text.slice(0, limit)}...` : text;
  return JSON.stringify(cut).replace(/[\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, "?");
}

/** Main's commit and the one place the branch leaves it. Throws when there is no single such place. */
export function branchBase(repo, mainRef, tip) {
  let main;
  try {
    main = git(repo, "rev-parse", "--verify", "--quiet", `${mainRef}^{commit}`).trim();
  } catch {
    throw new Error(`${mainRef} does not exist here, so nothing says what this branch changes. Fetch it first.`);
  }
  const bases = (spawnSync(GIT, ["merge-base", "--all", main, tip], { cwd: repo, encoding: "utf8" }).stdout ?? "").split("\n").filter(Boolean);
  if (bases.length !== 1) throw new Error(`${tip} has ${bases.length || "no"} common starting points with ${mainRef}, not one, so what it changes is not clear. Bring it up to date with main first.`);
  return { main, base: bases[0] };
}

/** Git's raw, NUL-separated diff as `{ path: "mode blob" }`: what each changed file became. */
export function rawChanges(raw) {
  const parts = raw.split("\0").filter(Boolean);
  const changes = {};
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const [, mode, , blob] = parts[i].split(" ");
    changes[parts[i + 1]] = `${mode} ${blob}`;
  }
  return changes;
}

const changesBetween = (repo, from, to) => rawChanges(git(repo, "diff-tree", "-r", "-z", "--raw", "--no-abbrev", "--no-renames", "--ignore-submodules=none", from, to));

/** Whether two sets of changes are the same once the lead's own paths are left out. */
export function sameWork(a, b, leadPaths) {
  const key = (changes) => JSON.stringify(Object.entries(changes).filter(([file]) => !matchesAny(file, leadPaths)).sort(([x], [y]) => (x < y ? -1 : 1)));
  return key(a) === key(b);
}

/** Recorded builds and corrections whose finished files are what this commit adds to its parent. */
function buildsOf(repo, commit, parent, records, leadPaths) {
  const tree = treeOf(repo, commit);
  let changes = null;
  return records.filter((r) => {
    if (!["build", "correct"].includes(r.role) || !BUILT.includes(r.outcome) || !r.company || r.start_commit !== parent) return false;
    if (r.content_tree === tree) return true;
    changes ??= changesBetween(repo, parent, commit);
    return Boolean(r.changes) && sameWork(r.changes, changes, leadPaths);
  });
}

/** Builds that began at this commit with the owner's word on who wrote everything before it. */
const statedAt = (commit, records) => records.filter((r) => r.role === "build" && r.start_commit === commit && r.earlier_authors?.length);

/**
 * Walk from `tip` back to main and account for each commit. `records` are this project's
 * run records. Each commit must be one of:
 *   - where a follow-on build began, when the owner said which companies wrote what came
 *     before it;
 *   - what a recorded build or correction left, on the commit it started from, with
 *     nothing added outside `leadPaths` (briefs and decision records);
 *   - the lead's own, touching only `leadPaths`;
 *   - an update from main whose result is what git produces by itself, with no edits.
 * Anything else comes back as `unexplained`, with the reason.
 */
export function traceAuthors(repo, tip, { main, records, leadPaths = [] }) {
  const companies = new Set();
  const stated = [];
  const done = (unexplained = null) => ({ companies: [...companies].sort(), stated, unexplained });
  let commit = tip;
  while (!isAncestor(repo, commit, main)) {
    const word = statedAt(commit, records);
    if (word.length) {
      // More than one statement about the same commit: every company named counts.
      for (const r of word) r.earlier_authors.forEach((company) => companies.add(company));
      stated.push(...word.map((r) => r.id));
      return done();
    }
    const [, ...parents] = git(repo, "rev-list", "--parents", "-n", "1", commit).trim().split(" ");
    if (parents.length === 1) {
      const builds = buildsOf(repo, commit, parents[0], records, leadPaths);
      const clean = builds.find((r) => !r.edited_between_runs);
      if (clean) companies.add(clean.company);
      else if (builds.length) return done({ commit, why: "someone changed the builder's files between its runs" });
      else if (!Object.keys(changesBetween(repo, parents[0], commit)).every((file) => matchesAny(file, leadPaths))) return done({ commit, why: "it is not what a recorded builder run left" });
    } else if (parents.length === 2 && isAncestor(repo, parents[1], main)) {
      const merged = spawnSync(GIT, ["merge-tree", "--write-tree", "--no-messages", parents[0], parents[1]], { cwd: repo, encoding: "utf8" });
      if (merged.status !== 0 || merged.stdout.trim() !== treeOf(repo, commit)) return done({ commit, why: "it updates the branch from main but also holds edits of its own" });
    } else {
      return done({ commit, why: parents.length ? "it merges work that is not on main" : "it has no parent" });
    }
    commit = parents[0];
  }
  return done();
}

/** Companies Wyatt's own records already tie to commits between `base` and `tip`, each with one such commit. */
export function recordedAuthors(repo, base, tip, records, leadPaths = []) {
  const found = new Map();
  for (const line of git(repo, "rev-list", "--parents", `${base}..${tip}`).trim().split("\n").filter(Boolean)) {
    const [commit, ...parents] = line.split(" ");
    for (const r of statedAt(commit, records)) r.earlier_authors.forEach((company) => found.set(company, commit));
    if (parents.length === 1) for (const r of buildsOf(repo, commit, parents[0], records, leadPaths)) found.set(r.company, commit);
  }
  return found;
}

const NAMES = [
  [/claude|anthropic/i, "anthropic"],
  [/codex|openai|chatgpt|\bgpt-/i, "openai"],
  [/gemini|antigravity|google-labs/i, "google"],
  [/\bgrok\b|\bxai\b/i, "xai"],
];

/** Commits between `base` and `tip` whose author line or credits name an AI company. */
export function namedCompanies(repo, base, tip) {
  const text = git(repo, "log", "-z", "--format=%H%x1f%an <%ae> %(trailers:key=Co-authored-by,valueonly,separator=%x2C)%x1f%s", `${base}..${tip}`);
  return text.split("\0").filter(Boolean).flatMap((entry) => {
    const [commit, credits, subject] = entry.split("\x1f");
    return NAMES.filter(([pattern]) => pattern.test(credits)).map(([, company]) => ({ commit, company, subject }));
  });
}
