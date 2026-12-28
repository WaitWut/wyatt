#!/usr/bin/env node
// Wyatt brief checker. Run it on every brief before it is sent to the builder:
//
//     node <wyatt>/scripts/check-brief.mjs docs/briefs/012-add-gift-wrap-option.md
//
// Run it from anywhere inside the project. It finds the project by its
// wyatt.settings.json.
//
// Why it exists: three kinds of brief mistakes each cost a round trip, and all three
// are mechanical.
//   1. A `file:line` citation that has drifted, for example a comment pushed down one
//      line by a new import.
//   2. A path that resolves nowhere, because the file was renamed or never existed.
//   3. A file listed under "Must not change" that the instructions also tell the
//      builder to change. A brief like that can only end with the builder stopping.
//   4. Sensitive work with a file its independent reviewer cannot be shown. The owner has
//      to agree to leave that out, and used to find out only after the build.
// It also checks that the brief names a model tier and an effort level, and that the
// project's read-only paths are listed as off limits.
//
// It cannot tell whether a cited line still says what the brief claims. Re-read
// citations against main when the brief is older than the last merge.
//
// Exit status: 1 if anything failed, 0 otherwise, 2 for bad usage. Warnings never
// fail the run.

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { findProjectRoot, loadSettings, matchesAny } from "./lib/settings.mjs";

const TIERS = ["mechanical", "default", "reasoning", "escalation"];

// Inline-code spans that look like a repository path, with an optional :line or :line-line.
const CITATION =
  /`([A-Za-z0-9_./-]+\.[A-Za-z0-9]{1,12})(?::(\d+)(?:-(\d+))?)?`/g;

// Files a reviewer that reads text cannot be shown.
const NOT_TEXT = /\.(?:pdf|png|jpe?g|gif|webp|avif|ico|bmp|tiff?|psd|zip|gz|7z|tar|docx?|xlsx?|pptx?|woff2?|ttf|otf|eot|mp[34]|mov|wav|webm|sqlite|db|exe|dll|wasm|jar)$/i;

const ALWAYS_SKIP = new Set(["node_modules", ".git", "dist", ".next", "build"]);

export async function checkBrief(briefPath, { root, settings }) {
  const markdown = (await readFile(path.resolve(briefPath), "utf8")).replace(/\r\n/g, "\n");
  const failures = [];
  const warnings = [];
  const skipped = [];
  const searchRoots = settings.brief_checker?.search_roots ?? [""];
  const skip = new Set([
    ...ALWAYS_SKIP,
    settings.paths?.worktrees ?? ".wyatt-worktrees",
  ]);

  let allPaths;
  async function repositoryPaths(directory = root, prefix = "") {
    const found = [];
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (skip.has(entry.name)) continue;
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        found.push(
          ...(await repositoryPaths(path.join(directory, entry.name), relative)),
        );
      } else {
        found.push(relative);
      }
    }
    return found;
  }

  async function resolveDirect(cited) {
    for (const searchRoot of searchRoots) {
      try {
        const text = await readFile(path.join(root, searchRoot, cited), "utf8");
        return { lines: countLines(text) };
      } catch {
        /* try the next root */
      }
    }
    return null;
  }

  async function resolveCited(cited) {
    for (const searchRoot of searchRoots) {
      try {
        const text = await readFile(path.join(root, searchRoot, cited), "utf8");
        return { lines: countLines(text) };
      } catch {
        /* try the next root */
      }
    }
    allPaths ??= await repositoryPaths();
    const matches = allPaths.filter((candidate) => candidate.endsWith("/" + cited));
    if (matches.length === 1) {
      const text = await readFile(path.join(root, matches[0]), "utf8");
      return { lines: countLines(text), imprecise: matches[0] };
    }
    if (matches.length > 1) return { ambiguous: matches };
    return null;
  }

  // --- model tier and effort ------------------------------------------------
  const tierSection = section(markdown, /^###\s+Model tier\s*$/m);
  if (!tierSection) {
    failures.push('no "### Model tier" heading; every brief names its tier');
  } else if (!TIERS.some((tier) => new RegExp(`\\b${tier}\\b`).test(tierSection))) {
    failures.push(`"### Model tier" names none of: ${TIERS.join(", ")}`);
  }
  if (!section(markdown, /^###\s+Effort\s*$/m)) {
    failures.push('no "### Effort" heading; every brief names its effort level');
  }

  // --- what the independent review will meet --------------------------------------
  const areas = settings.sensitive_areas ?? [];
  const named = [...withoutMustNotChange(section(markdown, /^##\s+Files\s*$/m) ?? "").matchAll(/`([^`\s]+)`/g)].map((m) => m[1]);
  const touched = areas.filter((area) => named.some((file) => matchesAny(file, area.paths ?? [])));
  const review = section(markdown, /^##\s+Independent review\s*$/m);
  const answer = (label) => review?.match(new RegExp(`^[ \\t]*-[ \\t]+\\*\\*${label}:\\*\\*([^\\n]*(?:\\n(?!\\s*-\\s|\\s*\\n|#).*)*)`, "m"))?.[1].trim() ?? "";
  const area = answer("Sensitive area");
  const unreadable = answer("Files a reviewer can't read as text");
  const isNone = (text) => /^none\b(?!\s*\/)/i.test(text);
  const unfilled = (text) => !text || /^none\s*\//i.test(text);
  const pictures = named.filter((file) => NOT_TEXT.test(file) && !unreadable.includes(file));
  if (!review) {
    if (touched.length) failures.push(`this brief changes the sensitive area ${touched.map((a) => a.name).join(", ")}, but has no "## Independent review" section saying so`);
    else if (areas.length) warnings.push('no "## Independent review" section; say whether this touches a sensitive area');
  } else if (unfilled(area)) {
    failures.push('"Sensitive area" under "## Independent review" is not filled in');
  } else if (isNone(area)) {
    if (touched.length) failures.push(`"Sensitive area" says none, but the files belong to ${touched.map((a) => a.name).join(", ")}`);
  } else {
    if (unfilled(unreadable)) failures.push(`this is sensitive work, so "Files a reviewer can't read as text" under "## Independent review" must be filled in`);
    if (pictures.length) failures.push(`${pictures.join(", ")} cannot be shown to the independent reviewer as text. List it under "Files a reviewer can't read as text"`);
    if (!unfilled(unreadable) && !isNone(unreadable)) warnings.push("the independent review will need the owner's yes to leave out the files a reviewer can't read. Tell the owner before dispatch");
  }

  // --- citations ---------------------------------------------------------------
  const seen = new Set();
  for (const [, cited, from, to] of markdown.matchAll(CITATION)) {
    if (cited.includes("*")) continue;
    const key = `${cited}:${from ?? ""}:${to ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);

    // A bare filename such as `package.json:6` is checked when it sits directly in
    // one of the search roots. Otherwise it may be shorthand for a file deeper down,
    // so it is listed as unchecked instead of being reported as verified.
    if (!cited.includes("/")) {
      const direct = await resolveDirect(cited);
      if (!direct) {
        skipped.push(from ? `${cited}:${from}` : cited);
        continue;
      }
      for (const line of [from, to].filter(Boolean).map(Number)) {
        if (line > direct.lines) {
          failures.push(`${cited}:${line} cites a line past the end; the file has ${direct.lines} lines`);
        }
      }
      continue;
    }

    const resolved = await resolveCited(cited);
    if (!resolved) {
      // A brief may name files it is about to create. Only a line citation is
      // impossible against a file that does not exist.
      const where = searchRoots.map((r) => r || "the repository root").join(", ");
      if (from) failures.push(`${cited}:${from} does not resolve under ${where}, but a line is cited, so it cannot be a new file`);
      else warnings.push(`${cited} does not resolve under ${where}. Is it a file this brief creates?`);
      continue;
    }
    if (resolved.ambiguous) {
      failures.push(`${cited} matches ${resolved.ambiguous.length} files (${resolved.ambiguous.join(", ")}). Write the full path`);
      continue;
    }
    if (resolved.imprecise) {
      warnings.push(`${cited} resolves only as ${resolved.imprecise}. Write the full path`);
    }
    for (const line of [from, to].filter(Boolean).map(Number)) {
      if (line > resolved.lines) {
        failures.push(`${cited}:${line} cites a line past the end; the file has ${resolved.lines} lines`);
      }
    }
  }

  // --- forbidden versus required -------------------------------------------------
  const forbiddenText = mustNotChangeText(markdown);
  const forbidden = new Set(
    [...forbiddenText.matchAll(/`([A-Za-z0-9_./*-]*\/[A-Za-z0-9_./*-]+)`/g)].map((m) => m[1]),
  );
  const body = markdown.replace(forbiddenText, "");
  for (const item of forbidden) {
    if (item.includes("*")) continue;
    const quoted = item.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const mentions = [...body.matchAll(new RegExp("`" + quoted + "[:`]", "g"))].length;
    if (mentions > 0) {
      warnings.push(`${item} is listed under "Must not change" and also named ${mentions} time(s) elsewhere. Confirm the brief does not require changing it`);
    }
  }

  // --- read-only paths are listed ------------------------------------------------
  for (const readOnly of settings.read_only_paths ?? []) {
    const folder = readOnly.replace(/\/\*\*$/, "");
    if (!forbiddenText.includes(folder) && !/read-only paths from the settings file/i.test(forbiddenText)) {
      warnings.push(`read-only path ${readOnly} is not listed under "Must not change"`);
    }
  }

  if (skipped.length) {
    warnings.push(`not checked: ${skipped.join(", ")}. A bare filename that is not in a search root is shorthand; check these by hand`);
  }
  return { failures, warnings };
}

/** Lines in a file, not counting the empty piece after a final newline. */
function countLines(text) {
  const lines = text.split(/\r?\n/);
  if (lines.length > 1 && lines.at(-1) === "") lines.pop();
  return lines.length;
}

/** Where the "Must not change" bullet starts and ends, up to the next bold bullet. */
function mustNotChangeBullet(files) {
  const heading = /^[ \t]*-[ \t]+\*\*Must not change:?\*\*:?/m.exec(files);
  if (!heading) return null;
  const after = heading.index + heading[0].length;
  const next = files.slice(after).search(/^[ \t]*-[ \t]+\*\*/m);
  return { start: heading.index, end: next === -1 ? files.length : after + next };
}

/** The "Files" section without its "Must not change" bullet: what the brief may touch. */
function withoutMustNotChange(files) {
  const bullet = mustNotChangeBullet(files);
  return bullet ? files.slice(0, bullet.start) + files.slice(bullet.end) : files;
}

/** Text of a heading's section, up to the next heading of the same or higher level. */
function section(markdown, headingPattern) {
  const match = headingPattern.exec(markdown);
  if (!match) return null;
  const level = match[0].match(/^#+/)[0].length;
  const rest = markdown.slice(match.index + match[0].length);
  const end = rest.search(new RegExp(`^#{1,${level}}\\s`, "m"));
  return end === -1 ? rest : rest.slice(0, end);
}

/**
 * The "Must not change" list. In the Wyatt brief template it is a bullet inside
 * "## Files". Older briefs use a "## What not to do" section; accept both.
 */
function mustNotChangeText(markdown) {
  const parts = [];
  const legacy = section(markdown, /^##\s+What not to do\s*$/m);
  if (legacy) parts.push(legacy);
  const files = section(markdown, /^##\s+Files\s*$/m);
  if (files) {
    const bullet = mustNotChangeBullet(files);
    if (bullet) parts.push(files.slice(bullet.start, bullet.end));
  }
  return parts.join("\n");
}

async function main() {
  const briefs = process.argv.slice(2);
  if (briefs.length === 0) {
    process.stderr.write("usage: node check-brief.mjs <brief.md> [...]\n");
    process.exit(2);
  }
  const root = findProjectRoot(path.dirname(path.resolve(briefs[0])));
  if (!root) {
    process.stderr.write("No wyatt.settings.json found above the brief. Run Wyatt setup first.\n");
    process.exit(2);
  }
  const settings = loadSettings(root);

  let failed = false;
  for (const brief of briefs) {
    const { failures, warnings } = await checkBrief(brief, { root, settings });
    process.stdout.write(`\n${path.relative(root, path.resolve(brief))}\n`);
    for (const warning of warnings) process.stdout.write(`  warn  ${warning}\n`);
    for (const failure of failures) process.stdout.write(`  FAIL  ${failure}\n`);
    if (failures.length === 0) process.stdout.write("  ok    tier, effort, and every cited path and line it could find\n");
    failed ||= failures.length > 0;
  }
  process.stdout.write("\n");
  process.exit(failed ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("check-brief.mjs")) {
  await main();
}
