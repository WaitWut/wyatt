// Import this first in every script that starts a program. On Windows, Node (libuv)
// can look for a bare program name such as "git" in the working folder before PATH.
// A builder can write git.exe into its worktree, and the scripts run git there with
// the owner's rights. So the working folder is never searched: this variable stops
// it in Node versions that honour it, and every script starts git by the full path
// found here, which works in all of them.
import { existsSync } from "node:fs";
import path from "node:path";

process.env.NoDefaultCurrentDirectoryInExePath = "1";

/** A program's full path from PATH, skipping relative PATH entries, or null. */
export function onPathOnly(name) {
  const exts = process.platform === "win32" ? (path.extname(name) ? [""] : [".exe", ".cmd", ".bat", ".com"]) : [""];
  const dirs = (process.env.PATH ?? process.env.Path ?? "").split(path.delimiter).filter((dir) => dir && path.isAbsolute(dir));
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, name + ext);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

/** git, by full path. On Windows only git.exe counts: a .cmd would need a shell. */
export const GIT = (process.platform === "win32" ? onPathOnly("git.exe") : onPathOnly("git")) ?? "git";

/** A Windows system program by full path, such as taskkill. */
export const systemProgram = (name) => path.join(process.env.SystemRoot || "C:\\Windows", "System32", `${name}.exe`);
