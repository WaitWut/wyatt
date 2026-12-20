// Finds how to start an agent's command line tool without a shell. Node cannot start
// a .cmd file without one, and a shell would re-read every argument, so an npm shim is
// resolved to the script or program it runs.

import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";

export function resolveShim(command, label) {
  if (!command) throw new Error(`No command for ${label} in the machine file.`);
  let expanded = command.replace(/%([^%]+)%/g, (_, name) => process.env[name] ?? `%${name}%`);
  if (!/[\\/]/.test(expanded)) {
    const found = onPath(expanded);
    if (!found) throw new Error(`${label} (${expanded}) is not on PATH. Give its full path in the machine file.`);
    expanded = found;
  }
  if (!path.isAbsolute(expanded)) throw new Error(`The machine file's command for ${label} must be a full path, not ${expanded}.`);
  if (!existsSync(expanded)) throw new Error(`${label} not found at ${expanded} (machine file).`);
  expanded = realpathSync(expanded);
  const ext = path.extname(expanded).toLowerCase();
  if (ext === ".js" || ext === ".mjs" || ext === ".cjs") {
    return { file: process.execPath, prefix: [expanded], shown: expanded };
  }
  if (ext === ".cmd" || ext === ".bat") {
    const text = readFileSync(expanded, "utf8");
    // npm writes the target relative to the shim as %dp0%\..., %~dp0\... or %~dp0...
    // A script runs under this Node; a program (other than node.exe itself) runs as is.
    // Exactly one target, other than node.exe itself: anything else is a shim Wyatt
    // does not know, and guessing which program it runs is refused.
    // Not comments. A shim that chooses its program by a condition (other than npm's
    // own test for a node.exe beside it) is refused: which branch runs is not known here.
    const lines = text.split(/\r?\n/).filter((line) => !/^\s*(@?rem\b|::)/i.test(line));
    const npmNodeTest = (line) => /^\s*if\s+exist\s+"%~?dp0%?[\\/]?node\.exe"/i.test(line) && ![...line.matchAll(/"[^"]*\.(?:c|m)?js"|"[^"]*\.exe"/gi)].some((m) => !/node\.exe"$/i.test(m[0]));
    const conditional = lines.filter((line) => /\bif\b/i.test(line) && !npmNodeTest(line));
    if (conditional.length) throw new Error(`${expanded} chooses what to run by a condition (${conditional[0].trim()}). Point the machine file at ${label}'s .js entry point or its .exe.`);
    const runs = lines.filter((line) => !/^\s*set\b/i.test(line)).join("\n");
    const targets = [...new Set([...runs.matchAll(/"%~?dp0%?[\\/]?([^"%]+\.(?:c|m)?js|[^"%]+\.exe)"/gi)].map((m) => m[1].replace(/[\\/]/g, path.sep)))].filter((t) => !/(^|[\\/])node\.exe$/i.test(t));
    if (targets.length !== 1) throw new Error(`Cannot tell what ${expanded} runs (${targets.length} candidates). Point the machine file at ${label}'s .js entry point or its .exe.`);
    const script = targets[0];
    const full = path.join(path.dirname(expanded), script);
    if (!existsSync(full)) throw new Error(`${expanded} runs ${full}, which does not exist.`);
    const real = realpathSync(full);
    if (/\.exe$/i.test(real)) return { file: real, prefix: [], shown: expanded };
    return { file: process.execPath, prefix: [real], shown: expanded };
  }
  return { file: expanded, prefix: [], shown: expanded };
}

/** A bare command name, found the way a shell would, so a plain "codex" still works. */
function onPath(name) {
  const exts = process.platform === "win32" ? (path.extname(name) ? [""] : [".cmd", ".exe", ".bat"]) : [""];
  const dirs = (process.env.PATH ?? process.env.Path ?? "").split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, name + ext);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}
