#!/usr/bin/env node
// Private-string scan for the Wyatt kit itself. Run before every commit:
//
//     node scripts/scan-private-strings.mjs
//
// It reads a list of private strings (one per line, `#` starts a comment) and fails
// if any of them appears, ignoring case, in any file the repository would commit.
// Inside a git repository it scans what `git ls-files` lists, tracked plus untracked
// but not ignored. Outside one it walks the folder.
//
// The real list is private, so it never lives in the repository. The scan looks for it
// in this order:
//   1. the file named by the WYATT_PRIVATE_STRINGS environment variable
//   2. checks/private-strings.local.txt (ignored by git)
// If neither is there, the scan stops with an error and scans nothing. It never
// reports "ok" without a list. checks/private-strings.example.txt shows the format.
//
// Why: the kit is built from private projects. Names, paths and details from them
// must never reach the public kit, and reading for them by eye misses things.

import { GIT } from "./lib/no-cwd-exe.mjs";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const kitRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const ENV_VAR = "WYATT_PRIVATE_STRINGS";
export const LOCAL_LIST = "checks/private-strings.local.txt";
export const EXAMPLE_LIST = "checks/private-strings.example.txt";

/**
 * Where the real list is. Returns { path, source } when found, or { path: null, reason }
 * when not. An environment variable that names a missing file is an error, not a
 * fallback, so a typo cannot quietly switch to a different list.
 */
export function findList(root = kitRoot, env = process.env) {
  const fromEnv = env[ENV_VAR];
  if (fromEnv) {
    const resolved = path.resolve(fromEnv);
    if (existsSync(resolved)) return { path: resolved, source: ENV_VAR };
    return { path: null, reason: `${ENV_VAR} is set to ${resolved}, but that file does not exist.` };
  }
  const local = path.join(root, LOCAL_LIST);
  if (existsSync(local)) return { path: local, source: LOCAL_LIST };
  return {
    path: null,
    reason:
      `No private-string list found. Set ${ENV_VAR} to the list's path, or create ${LOCAL_LIST}. ` +
      `See ${EXAMPLE_LIST} for the format.`,
  };
}

export function loadPatterns(listPath) {
  return readFileSync(listPath, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

export function filesToScan(root = kitRoot) {
  try {
    const out = execFileSync(
      GIT,
      ["ls-files", "--cached", "--others", "--exclude-standard"],
      { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    );
    return out.split(/\r?\n/).filter(Boolean);
  } catch {
    const found = [];
    const walk = (dir, prefix) => {
      for (const name of readdirSync(dir)) {
        if (name === ".git" || name === "node_modules") continue;
        const full = path.join(dir, name);
        const rel = prefix ? `${prefix}/${name}` : name;
        if (statSync(full).isDirectory()) walk(full, rel);
        else found.push(rel);
      }
    };
    walk(root, "");
    return found;
  }
}

/** Scan the kit against the list at listPath. Returns the hits; empty means clean. */
export function scan(root, listPath) {
  const patterns = loadPatterns(listPath).map((p) => p.toLowerCase());
  const listRel = path.relative(root, listPath).split(path.sep).join("/");
  const hits = [];
  for (const file of filesToScan(root)) {
    if (file === listRel || file === LOCAL_LIST) continue;
    let text;
    try {
      text = readFileSync(path.join(root, file), "utf8");
    } catch {
      continue;
    }
    const lines = text.split(/\r?\n/);
    lines.forEach((line, index) => {
      const lower = line.toLowerCase();
      for (const pattern of patterns) {
        if (lower.includes(pattern)) hits.push({ file, line: index + 1, pattern });
      }
    });
  }
  return hits;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const list = findList();
  if (!list.path) {
    process.stderr.write(`Scan not run: ${list.reason}\nNothing was scanned.\n`);
    process.exit(2);
  }
  if (loadPatterns(list.path).length === 0) {
    process.stderr.write(`Scan not run: the list at ${list.path} has no entries.\nNothing was scanned.\n`);
    process.exit(2);
  }
  const hits = scan(kitRoot, list.path);
  if (hits.length) {
    process.stdout.write("Private strings found. Remove them before committing:\n");
    for (const hit of hits) process.stdout.write(`  ${hit.file}:${hit.line}  "${hit.pattern}"\n`);
    process.exit(1);
  }
  process.stdout.write(`ok: no private strings in ${filesToScan().length} files (list from ${list.source})\n`);
}
