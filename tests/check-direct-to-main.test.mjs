// The direct-to-main check must see every path a commit touches, including both sides
// of a rename and names git would otherwise quote.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BASE_SETTINGS, git, makeProject } from "./helpers/temp-repo.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, "..", "scripts", "check-direct-to-main.mjs");
const check = (cwd, ...args) => spawnSync(process.execPath, [script, ...args], { cwd, encoding: "utf8" });

function project(t) {
  const p = makeProject({ ...BASE_SETTINGS, direct_to_main_paths: ["docs/briefs/**"] });
  t.after(() => p.cleanup());
  return p.main;
}

test("moving a file out of the briefs folder is caught (fails if renames hide the source path)", (t) => {
  const main = project(t);
  mkdirSync(path.join(main, "src"));
  writeFileSync(path.join(main, "src", "app.js"), "real code\n".repeat(20));
  git(main, "add", ".");
  git(main, "commit", "-q", "-m", "code");
  mkdirSync(path.join(main, "docs", "briefs"), { recursive: true });
  git(main, "mv", "src/app.js", "docs/briefs/app.js");
  const run = check(main);
  assert.equal(run.status, 1, run.stdout + run.stderr);
  assert.match(run.stdout, /src\/app\.js/);
});

test("a brief with an unusual name passes (fails if quoted names are misread)", (t) => {
  const main = project(t);
  mkdirSync(path.join(main, "docs", "briefs"), { recursive: true });
  writeFileSync(path.join(main, "docs", "briefs", "001-café brief.md"), "brief\n");
  git(main, "add", ".");
  const run = check(main);
  assert.equal(run.status, 0, run.stdout + run.stderr);
});

test("listed page copy goes through a pull request even in a folder that holds notes (fails if it can go straight to main)", (t) => {
  const main = project(t);
  const file = path.join(main, "wyatt.settings.json");
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), lead_copy_paths: ["docs/briefs/page*.md"] }));
  mkdirSync(path.join(main, "docs", "briefs"), { recursive: true });
  writeFileSync(path.join(main, "docs", "briefs", "page-one.md"), "page\n");
  git(main, "add", "docs");
  const run = check(main);
  assert.equal(run.status, 1, run.stdout + run.stderr);
});
