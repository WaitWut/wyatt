// Builds throwaway git repositories for the script tests: a bare "origin", a main
// checkout with a committed wyatt.settings.json, and helpers to run git and pwsh.

import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/**
 * A new temporary folder, by its full name. Windows can hand out a short form of the
 * temporary folder (C:\Users\RUNNER~1), and git reports the long one.
 */
export function tempDir(prefix) {
  return realpathSync.native(mkdtempSync(path.join(tmpdir(), prefix)));
}

export function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

export function hasPwsh() {
  return spawnSync("pwsh", ["-NoProfile", "-Command", "exit 0"], { stdio: "ignore" }).status === 0;
}

export function pwsh(cwd, script, ...args) {
  const result = spawnSync("pwsh", ["-NoProfile", "-NonInteractive", "-File", script, ...args], {
    cwd,
    encoding: "utf8",
  });
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

export function pwshCommand(cwd, command) {
  const result = spawnSync("pwsh", ["-NoProfile", "-NonInteractive", "-Command", command], {
    cwd,
    encoding: "utf8",
  });
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

export const BASE_SETTINGS = {
  wyatt: "1",
  project: { name: "Test", repo_root: "", main_branch: "main", remote: "origin" },
  paths: { worktrees: ".wyatt-worktrees", branch_prefix: "wyatt/", agents_file: "AGENTS.md" },
  builder: { codex_command: "codex", windows_sandbox: "elevated", sandbox_shell_dir: null },
  read_only_paths: ["design/**"],
  builder_forbidden_paths: [".github/workflows/**"],
};

/** A main checkout pushed to a bare origin, with settings committed on main. */
export function makeProject(settings = BASE_SETTINGS, files = {}) {
  const root = tempDir("wyatt-test-");
  const origin = path.join(root, "origin.git");
  const main = path.join(root, "main");
  mkdirSync(main);
  git(root, "init", "-q", "--bare", "-b", "main", origin);
  git(main, "init", "-q", "-b", "main");
  git(main, "config", "user.email", "test@example.invalid");
  git(main, "config", "user.name", "Test");
  git(main, "config", "core.autocrlf", "false");
  git(main, "remote", "add", "origin", origin);
  writeFileSync(path.join(main, "wyatt.settings.json"), JSON.stringify({ ...settings, project: { ...settings.project, repo_root: main } }, null, 2) + "\n");
  writeFileSync(path.join(main, ".gitignore"), ".wyatt-worktrees/\n");
  writeFileSync(path.join(main, "README.md"), "test\n");
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(main, name)), { recursive: true });
    writeFileSync(path.join(main, name), text);
  }
  git(main, "add", "-A");
  git(main, "commit", "-q", "-m", "start");
  git(main, "push", "-q", "-u", "origin", "main");
  return {
    root,
    origin,
    main,
    worktree(name, ...extra) {
      const dir = path.join(main, ".wyatt-worktrees", name);
      git(main, "worktree", "add", "-q", "--no-track", dir, "-b", `wyatt/${name}`, ...(extra.length ? extra : ["origin/main"]));
      return dir;
    },
    cleanup() {
      rmSync(root, { recursive: true, force: true, maxRetries: 3 });
    },
  };
}
