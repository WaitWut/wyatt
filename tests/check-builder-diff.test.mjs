// The builder diff check finds what a plain `git status` and `git diff --stat` miss.

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { git, makeProject } from "./helpers/temp-repo.mjs";
import { checkBuilderDiff } from "../scripts/check-builder-diff.mjs";

function setup(t, name) {
  const project = makeProject();
  t.after(() => project.cleanup());
  const tree = project.worktree(name);
  git(tree, "config", "user.email", "builder@example.invalid");
  git(tree, "config", "user.name", "Builder");
  return { tree, start: git(tree, "rev-parse", "HEAD"), branch: `wyatt/${name}` };
}

test("a builder commit is blocking (fails if committed work can slip past review)", (t) => {
  const { tree, start, branch } = setup(t, "commits");
  writeFileSync(path.join(tree, "hidden.txt"), "x\n");
  git(tree, "add", "hidden.txt");
  git(tree, "commit", "-q", "-m", "builder commit");
  const result = checkBuilderDiff({ worktree: tree, start, branch });
  assert.equal(result.commits.length, 1);
  assert.ok(result.files.some((f) => f.file === "hidden.txt"), "a committed file must still be listed for review");
  assert.ok(result.blocking.some((b) => b.includes("commit")));
});

test("staged changes are blocking and still listed (fails if staging hides a file)", (t) => {
  const { tree, start, branch } = setup(t, "staged");
  writeFileSync(path.join(tree, "README.md"), "changed\n");
  git(tree, "add", "README.md");
  const result = checkBuilderDiff({ worktree: tree, start, branch });
  assert.deepEqual(result.staged, ["README.md"]);
  assert.ok(result.files.some((f) => f.file === "README.md"));
  assert.ok(result.blocking.some((b) => b.includes("staged")));
});

test("new files are listed (fails if untracked files drop out of review)", (t) => {
  const { tree, start, branch } = setup(t, "untracked");
  writeFileSync(path.join(tree, "new.txt"), "x\n");
  const result = checkBuilderDiff({ worktree: tree, start, branch });
  assert.deepEqual(result.files, [{ status: "?", file: "new.txt" }]);
  assert.equal(result.blocking.length, 0);
});

test("editing the settings or a forbidden path is blocking (fails if a builder can steer the next run)", (t) => {
  const { tree, start, branch } = setup(t, "forbidden");
  writeFileSync(path.join(tree, "wyatt.settings.json"), "{}\n");
  mkdirSync(path.join(tree, "design"));
  writeFileSync(path.join(tree, "design", "mock.txt"), "x\n");
  mkdirSync(path.join(tree, ".claude"));
  writeFileSync(path.join(tree, ".claude", "settings.json"), "{}\n");
  const result = checkBuilderDiff({ worktree: tree, start, branch });
  const hits = result.blocking.join("\n");
  assert.match(hits, /wyatt\.settings\.json/);
  assert.match(hits, /design\/mock\.txt/);
  assert.match(hits, /\.claude\/settings\.json/);
});

test("a clean worktree has nothing to report (fails if the check cries wolf)", (t) => {
  const { tree, start, branch } = setup(t, "clean");
  const result = checkBuilderDiff({ worktree: tree, start, branch });
  assert.deepEqual(result.files, []);
  assert.deepEqual(result.blocking, []);
});

test("a deleted file is listed (fails if deletions drop out of review)", (t) => {
  const { tree, start, branch } = setup(t, "deleted");
  rmSync(path.join(tree, "README.md"));
  const result = checkBuilderDiff({ worktree: tree, start, branch });
  assert.deepEqual(result.files, [{ status: "D", file: "README.md" }]);
});

test("a configured forbidden path and a nested agents file are blocking (fails if only the built-in list is checked)", (t) => {
  const { tree, start, branch } = setup(t, "configured");
  mkdirSync(path.join(tree, ".github", "workflows"), { recursive: true });
  writeFileSync(path.join(tree, ".github", "workflows", "ci.yml"), "x\n");
  mkdirSync(path.join(tree, "web"));
  writeFileSync(path.join(tree, "web", "AGENTS.md"), "x\n");
  const hits = checkBuilderDiff({ worktree: tree, start, branch }).blocking.join("\n");
  assert.match(hits, /\.github\/workflows\/ci\.yml/);
  assert.match(hits, /web\/AGENTS\.md/);
});

test("non-ASCII names and different case still hit guarded paths (fails if quoting or case lets a file through)", (t) => {
  const { tree, start, branch } = setup(t, "unicode");
  mkdirSync(path.join(tree, "design"));
  writeFileSync(path.join(tree, "design", "caf\u00e9 plan.txt"), "x\n");
  const hits = checkBuilderDiff({ worktree: tree, start, branch }).blocking.join("\n");
  assert.match(hits, /design\/caf\u00e9 plan\.txt/);
  if (process.platform === "win32") {
    writeFileSync(path.join(tree, "Wyatt.Settings.json"), "{}\n");
    const again = checkBuilderDiff({ worktree: tree, start, branch }).blocking.join("\n");
    assert.match(again, /Wyatt\.Settings\.json/i);
  }
});

test("an ignored file in a guarded path is blocking (fails if .gitignore can hide a forbidden file)", (t) => {
  const { tree, start, branch } = setup(t, "ignored");
  mkdirSync(path.join(tree, ".claude"));
  const exclude = path.join(git(tree, "rev-parse", "--git-common-dir"), "info", "exclude");
  writeFileSync(exclude, ".claude/\n");
  writeFileSync(path.join(tree, ".claude", "settings.local.json"), "{}\n");
  const hits = checkBuilderDiff({ worktree: tree, start, branch }).blocking.join("\n");
  assert.match(hits, /ignored file.*\.claude\/settings\.local\.json/);
});

test("an index flag hiding a change is blocking (fails if assume-unchanged can hide an edit)", (t) => {
  const { tree, start, branch } = setup(t, "flagged");
  git(tree, "update-index", "--assume-unchanged", "README.md");
  writeFileSync(path.join(tree, "README.md"), "hidden edit\n");
  const hits = checkBuilderDiff({ worktree: tree, start, branch }).blocking.join("\n");
  assert.match(hits, /index flag: README\.md/);
});

test("a switched branch or a HEAD moved back is blocking (fails if the start point can drift unseen)", (t) => {
  const { tree, start, branch } = setup(t, "moved");
  git(tree, "switch", "-q", "-c", "elsewhere");
  assert.match(checkBuilderDiff({ worktree: tree, start, branch }).blocking.join("\n"), /not wyatt\/moved/);
  git(tree, "switch", "-q", branch);
  writeFileSync(path.join(tree, "a.txt"), "x\n");
  git(tree, "add", "a.txt");
  git(tree, "commit", "-q", "-m", "a");
  const later = git(tree, "rev-parse", "HEAD");
  git(tree, "reset", "-q", "--hard", start);
  // From the later commit's point of view, HEAD went backwards.
  const hits = checkBuilderDiff({ worktree: tree, start: later, branch }).blocking.join("\n");
  assert.match(hits, /HEAD moved/);
});

test("a short or moving start is refused (fails if --start HEAD hides everything)", (t) => {
  const { tree, branch } = setup(t, "short-start");
  assert.throws(() => checkBuilderDiff({ worktree: tree, start: "HEAD", branch }), /full commit id/);
});

test("the command line runs the check whatever the file name's case (fails if the entry point is skipped)", (t) => {
  const { tree, start, branch } = setup(t, "cli");
  writeFileSync(path.join(tree, "wyatt.settings.json"), "{}\n");
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "scripts", "check-builder-diff.mjs");
  const result = spawnSync(process.execPath, [script, "--worktree", tree, "--branch", branch, "--start", start], { encoding: "utf8" });
  assert.equal(result.status, 1, result.stdout + result.stderr);
  const bare = spawnSync(process.execPath, [script], { encoding: "utf8" });
  assert.equal(bare.status, 2);
  if (process.platform === "win32") {
    const mixed = spawnSync(process.execPath, [script.replace("check-builder-diff", "Check-Builder-Diff")], { encoding: "utf8" });
    assert.equal(mixed.status, 2);
  }
});
