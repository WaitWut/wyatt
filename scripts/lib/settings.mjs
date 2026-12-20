// Shared helpers for the Wyatt scripts: find and read wyatt.settings.json, and match
// repository paths against the simple globs the settings file uses.

import { GIT } from "./no-cwd-exe.mjs";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export const SETTINGS_FILE = "wyatt.settings.json";

/** Walk up from `start` until a folder holds wyatt.settings.json. */
export function findProjectRoot(start = process.cwd()) {
  let dir = path.resolve(start);
  for (;;) {
    if (existsSync(path.join(dir, SETTINGS_FILE))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/** Read the settings file. Throws with a plain message when it is missing or broken. */
export function loadSettings(root) {
  const file = path.join(root, SETTINGS_FILE);
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    throw new Error(`No ${SETTINGS_FILE} at ${root}. Run Wyatt setup first.`);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${file} is not valid JSON: ${error.message}`);
  }
}

/**
 * Turn a settings glob into a regular expression.
 *   `docs/briefs/**`  matches the folder and everything under it
 *   `*`               matches within one folder level
 * Paths are compared with forward slashes.
 */
export function globToRegExp(glob, ignoreCase = process.platform === "win32") {
  let pattern = "";
  for (let i = 0; i < glob.length; i++) {
    const char = glob[i];
    if (char === "*" && glob[i + 1] === "*") {
      pattern += ".*";
      i++;
    } else if (char === "*") {
      pattern += "[^/]*";
    } else if (char === "?") {
      pattern += "[^/]";
    } else {
      pattern += char.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  // `folder/**` should also match the bare folder name.
  pattern = pattern.replace(/\/\.\*$/, "(?:/.*)?");
  // `**/NAME` should also match NAME at the root.
  pattern = pattern.replace(/^\.\*\//, "(?:.*/)?");
  // Windows file systems ignore case, so `Design/x` is the same folder as `design/x`.
  return new RegExp(`^${pattern}$`, ignoreCase ? "i" : "");
}

export function matchesAny(relativePath, globs = []) {
  const posix = relativePath.replace(/\\/g, "/");
  return globs.some((glob) => globToRegExp(glob).test(posix));
}

/**
 * Read wyatt.settings.json from a place a builder cannot change: the committed file at the
 * commit refs/remotes/<remote>/<main> points to, found through the main checkout. A builder
 * worktree's own copy is never read. A draft (the main checkout's uncommitted file) is used
 * only with { allowDraft: true }, only when nothing is committed on main yet, and only from
 * the main checkout itself: that is setup. Mirrors scripts/lib/settings.ps1.
 */
export function loadTrustedSettings(start = process.cwd(), { allowDraft = false } = {}) {
  const git = (cwd, ...args) => execFileSync(GIT, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  let commonDir;
  try {
    commonDir = git(start, "rev-parse", "--path-format=absolute", "--git-common-dir");
  } catch {
    throw new Error("Not inside a git repository. Run this from the project or one of its worktrees.");
  }
  const mainRoot = path.dirname(path.resolve(commonDir));
  let draft = null;
  try {
    draft = loadSettings(mainRoot);
  } catch {
    draft = null;
  }
  const remote = draft?.project?.remote || "origin";
  const mainBranch = draft?.project?.main_branch || "main";

  let commit = null;
  let committed = null;
  try {
    commit = git(mainRoot, "rev-parse", "--verify", "--quiet", `refs/remotes/${remote}/${mainBranch}^{commit}`);
    committed = git(mainRoot, "show", `${commit}:${SETTINGS_FILE}`);
  } catch {
    committed = null;
  }
  if (committed) {
    let settings;
    try {
      settings = JSON.parse(committed);
    } catch (error) {
      throw new Error(`${SETTINGS_FILE} on ${remote}/${mainBranch} is not valid JSON: ${error.message}`);
    }
    const committedRemote = settings.project?.remote || "origin";
    const committedMain = settings.project?.main_branch || "main";
    if (committedRemote !== remote || committedMain !== mainBranch) {
      throw new Error(`The main checkout names ${remote}/${mainBranch} but the settings committed there name ${committedRemote}/${committedMain}.`);
    }
    return { settings, mainRoot, source: `${remote}/${mainBranch}`, commit };
  }

  if (!allowDraft) {
    throw new Error(`No ${SETTINGS_FILE} committed on ${remote}/${mainBranch}. Merge the setup first (fetch if it is merged).`);
  }
  if (!draft) throw new Error(`No readable ${SETTINGS_FILE} in the main checkout at ${mainRoot}. Run Wyatt setup first.`);
  const top = path.resolve(git(start, "rev-parse", "--show-toplevel"));
  if (top.toLowerCase() !== mainRoot.toLowerCase()) {
    throw new Error("Draft settings are for setup only, from the main checkout. A worktree never uses a draft.");
  }
  return { settings: draft, mainRoot, source: "draft", commit: null };
}
