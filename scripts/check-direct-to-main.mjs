#!/usr/bin/env node
// Wyatt direct-to-main check. The lead may commit straight to main only for the
// paths listed in `direct_to_main_paths` in wyatt.settings.json (normally briefs and
// decisions). Run this before such a commit:
//
//     node <wyatt>/scripts/check-direct-to-main.mjs            checks staged files
//     node <wyatt>/scripts/check-direct-to-main.mjs HEAD~1..HEAD   checks a range
//
// Why: every project already committed briefs straight to main, because a brief must
// be on main before it is sent. With no written limit, the habit spread to small code
// fixes, which then deployed without passing the merge gate.
//
// Exit status: 1 if any file is outside the allowed paths, 0 otherwise, 2 for errors.

import { GIT } from "./lib/no-cwd-exe.mjs";
import { execFileSync } from "node:child_process";
import { findProjectRoot, loadSettings, matchesAny } from "./lib/settings.mjs";

const root = findProjectRoot();
if (!root) {
  process.stderr.write("No wyatt.settings.json found. Run Wyatt setup first.\n");
  process.exit(2);
}
const settings = loadSettings(root);
const allowed = settings.direct_to_main_paths ?? [];

const range = process.argv[2];
// --no-renames lists both sides of a rename, so moving a file out of an allowed folder
// counts as touching the file outside it. -z keeps unusual file names intact.
const list = ["--name-only", "--no-renames", "-z"];
const args = ["-c", "core.quotePath=false", "diff", ...(range ? [...list, range] : ["--cached", ...list])];
let output;
try {
  output = execFileSync(GIT, args, { cwd: root, encoding: "utf8" });
} catch (error) {
  process.stderr.write(`git ${args.join(" ")} failed: ${error.message}\n`);
  process.exit(2);
}
const files = output.split("\0").filter(Boolean);

if (files.length === 0) {
  process.stdout.write(range ? `No files changed in ${range}.\n` : "Nothing staged.\n");
  process.exit(0);
}
if (allowed.length === 0) {
  process.stdout.write("direct_to_main_paths is empty: nothing may go straight to main. Use a pull request.\n");
  process.exit(1);
}

// The app's own copy goes through a pull request, even in a folder that holds notes.
const outside = files.filter((file) => !matchesAny(file, allowed) || matchesAny(file, settings.lead_copy_paths ?? []));
if (outside.length) {
  process.stdout.write("These files may not go straight to main. Use a pull request:\n");
  for (const file of outside) process.stdout.write(`  ${file}\n`);
  process.stdout.write(`Allowed: ${allowed.join(", ")}\n`);
  process.exit(1);
}
process.stdout.write(`ok: ${files.length} file(s), all inside ${allowed.join(", ")}\n`);
