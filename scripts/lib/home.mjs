// Wyatt's private folder on this machine: the machine file, run records, sandbox
// proofs, per-run temporary folders and review snapshots. It lives outside every
// repository, so a builder's sandbox can never write to it.
//
//   Windows: %LOCALAPPDATA%\wyatt
//   Elsewhere: ~/.local/share/wyatt
//   Set WYATT_HOME to use another folder (tests, or a trial beside a working setup)
//
// The machine file (machine.json) holds what differs between computers and must never
// be committed: where each agent's command line tool is installed and which sandbox it
// uses. Example:
//
//   { "agents": { "codex": { "command": "C:/Users/me/AppData/Roaming/npm/codex.cmd",
//                            "windows_sandbox": "elevated", "shell_dir": null } } }

import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

export function wyattHome() {
  if (process.env.WYATT_HOME) return path.resolve(process.env.WYATT_HOME);
  if (process.platform === "win32") {
    const base = process.env.LOCALAPPDATA || path.join(homedir(), "AppData", "Local");
    return path.join(base, "wyatt");
  }
  return path.join(homedir(), ".local", "share", "wyatt");
}

export function homePath(...parts) {
  return path.join(wyattHome(), ...parts);
}

export function ensureDir(dir) {
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

/** Write JSON through a temporary file, so a reader never sees half a file. */
export function writeJson(file, value) {
  ensureDir(path.dirname(file));
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(value, null, 2) + "\n");
  renameSync(temp, file);
}

export function machineFile() {
  return homePath("machine.json");
}

/** The machine file, or a plain error saying how to create it. */
export function loadMachine() {
  const file = machineFile();
  if (!existsSync(file)) {
    throw new Error(`No machine file at ${file}. Wyatt setup writes it: it says where each agent is installed on this computer.`);
  }
  try {
    return readJson(file);
  } catch (error) {
    throw new Error(`${file} is not valid JSON: ${error.message}`);
  }
}
