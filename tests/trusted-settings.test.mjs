// The launcher and cleanup read wyatt.settings.json from the remote's main branch, never from a
// builder worktree's copy.

import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hasPwsh, makeProject, pwshCommand } from "./helpers/temp-repo.mjs";
import { loadTrustedSettings } from "../scripts/lib/settings.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const helper = path.join(here, "..", "scripts", "lib", "settings.ps1");
const read = (cwd, draft = false) =>
  pwshCommand(cwd, `$ErrorActionPreference='Stop'; . '${helper}'; $f = Get-WyattSettings${draft ? " -AllowDraft" : ""}; "$($f.Source)|$($f.Settings.builder.codex_command)"`);

test("a worktree's edited settings are ignored (fails if the launcher trusts the builder's copy)", { skip: !hasPwsh() && "pwsh not installed" }, (t) => {
  const project = makeProject();
  t.after(() => project.cleanup());
  const tree = project.worktree("edit-settings");
  const edited = { builder: { codex_command: "C:/not-reviewed/codex.cmd" } };
  writeFileSync(path.join(tree, "wyatt.settings.json"), JSON.stringify(edited));
  const result = read(tree);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), "origin/main|codex");

  const node = loadTrustedSettings(tree);
  assert.equal(node.source, "origin/main");
  assert.equal(node.settings.builder.codex_command, "codex");
});

test("draft settings are used only during setup, and only from the main checkout (fails if a draft leaks into a normal run)", { skip: !hasPwsh() && "pwsh not installed" }, (t) => {
  const project = makeProject();
  t.after(() => project.cleanup());
  const tree = project.worktree("no-settings-on-main");
  // Pretend setup has not merged: point main's remote-tracking ref at a commit without settings.
  pwshCommand(project.main, "git rm -q wyatt.settings.json; git commit -q -m drop; git push -q origin main; git checkout -q HEAD~1 -- wyatt.settings.json");
  pwshCommand(tree, "git fetch -q origin");
  const refused = /No wyatt\.settings\.json committed|Draft settings are for setup only/;
  for (const [cwd, draft] of [[tree, true], [tree, false], [project.main, false]]) {
    const run = read(cwd, draft);
    assert.notEqual(run.status, 0, `${cwd} draft=${draft} was allowed`);
    assert.match(run.stderr + run.stdout, refused);
  }
  assert.throws(() => loadTrustedSettings(tree, { allowDraft: true }), refused);
  assert.throws(() => loadTrustedSettings(project.main), refused);

  const fromMain = read(project.main, true);
  assert.equal(fromMain.status, 0, fromMain.stderr);
  assert.match(fromMain.stdout, /^draft\|codex\s*$/m);
  assert.equal(loadTrustedSettings(project.main, { allowDraft: true }).source, "draft");
});
