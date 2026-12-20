// The cleanup script removes only worktrees whose work is merged and that no run owns.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { git, hasPwsh, makeProject, pwsh } from "./helpers/temp-repo.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, "..", "scripts", "cleanup-worktrees.ps1");

/** A worktree whose one commit has been merged into main on the remote. */
function mergedTree(project, name, branch = `wyatt/${name}`) {
  const dir = path.join(project.main, ".wyatt-worktrees", name);
  git(project.main, "worktree", "add", "-q", "--no-track", dir, "-b", branch, "origin/main");
  const tree = dir;
  git(tree, "config", "user.email", "b@example.invalid");
  git(tree, "config", "user.name", "B");
  writeFileSync(path.join(tree, `${name}.txt`), "x\n");
  git(tree, "add", `${name}.txt`);
  git(tree, "commit", "-q", "-m", name);
  git(tree, "push", "-q", "origin", branch);
  git(project.main, "fetch", "-q", "origin");
  git(project.main, "merge", "-q", "--no-ff", "-m", `merge ${name}`, `origin/${branch}`);
  git(project.main, "push", "-q", "origin", "main");
  return tree;
}

test("cleanup keeps live, locked, foreign and unknown work, and removes only merged work (fails if any live tree is deleted)", { skip: !hasPwsh() && "pwsh not installed" }, (t) => {
  const project = makeProject();
  t.after(() => project.cleanup());

  const inFlight = project.worktree("in-flight");
  const locked = mergedTree(project, "locked");
  git(project.main, "worktree", "lock", "--reason", "wyatt run", locked);
  const done = mergedTree(project, "done");
  const dirtyMerged = mergedTree(project, "dirty");
  writeFileSync(path.join(dirtyMerged, "notes.txt"), "unsaved\n");
  // Merged and clean, so only the branch-prefix rule keeps it.
  const foreignDir = mergedTree(project, "foreign", "other/foreign");
  // Merged, with an unsaved file that the owner's git config hides from a plain status.
  const hidden = mergedTree(project, "hidden");
  git(hidden, "config", "status.showUntrackedFiles", "no");
  git(project.main, "config", "status.showUntrackedFiles", "no");
  writeFileSync(path.join(hidden, "unsaved.txt"), "work\n");
  const unknown = path.join(project.main, ".wyatt-worktrees", "unknown");
  mkdirSync(unknown);
  writeFileSync(path.join(unknown, "keep.txt"), "x\n");

  const dry = pwsh(project.main, script);
  assert.equal(dry.status, 0, dry.stderr + dry.stdout);
  assert.match(dry.stdout, /would remove\s+done/);
  assert.match(dry.stdout, /NOT REGISTERED unknown/);

  const run = pwsh(project.main, script, "-Execute");
  assert.equal(run.status, 0, run.stderr + run.stdout);

  assert.ok(existsSync(inFlight), "the in-flight worktree was deleted");
  assert.ok(existsSync(locked), "the locked worktree was deleted");
  assert.ok(existsSync(path.join(dirtyMerged, "notes.txt")), "unsaved work was deleted");
  assert.ok(existsSync(foreignDir), "a worktree outside the branch prefix was deleted");
  assert.ok(existsSync(path.join(hidden, "unsaved.txt")), "an untracked file hidden by git config was deleted");
  assert.ok(existsSync(path.join(unknown, "keep.txt")), "an unregistered folder was deleted");
  assert.ok(!existsSync(done), "the merged worktree was not removed");

  const remoteBranches = git(project.main, "ls-remote", "--heads", "origin");
  assert.doesNotMatch(remoteBranches, /refs\/heads\/wyatt\/done/);
  assert.match(remoteBranches, /refs\/heads\/wyatt\/locked/);
});

test("cleanup never forces a removal, never prunes, and leases every remote delete (fails if one of those comes back)", () => {
  const text = readFileSync(script, "utf8").replace(/<#[\s\S]*?#>/g, "").split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
  assert.match(text, /--force-with-lease=refs\/heads\/\$\{branch\}:\$\(\$entry\.Tip\)/);
  assert.doesNotMatch(text, /worktree remove[^\n]*(--force|-f\b)/);
  assert.doesNotMatch(text, /Remove-Item/);
  assert.doesNotMatch(text, /worktree prune/);
  assert.equal((text.match(/git push/g) ?? []).length, 1, "every remote push must be the one leased delete");
});
