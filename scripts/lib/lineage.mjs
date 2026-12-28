// Who wrote the commits on a branch.
//
// A passed verify run says the checks passed. It says nothing about who wrote the code.
// So before a red team, the launcher walks the branch back to main and accounts for
// every commit with its own run records. A commit it cannot account for stops the review.
// Nothing here changes the repository: what `git merge-tree` writes goes to a private folder.

import { GIT } from "./no-cwd-exe.mjs";
import { isUtf8 } from "node:buffer";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { matchesAny } from "./settings.mjs";
import { compareWording, notCopyFile } from "./wording.mjs";

const git = (cwd, ...args) => execFileSync(GIT, ["-c", "core.quotePath=false", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 256 * 1024 * 1024 });
const isAncestor = (cwd, a, b) => spawnSync(GIT, ["merge-base", "--is-ancestor", a, b], { cwd, stdio: "ignore" }).status === 0;
const treeOf = (cwd, commit) => git(cwd, "rev-parse", `${commit}^{tree}`).trim();

/** Outcomes of a build or correction whose files may be landed. */
export const BUILT = ["completed", "failed", "stopped", "no-verdict"];

/** Text a branch's author controls, made safe to print on one line of the launcher's output. */
export function printable(text, limit = 160) {
  const cut = text.length > limit ? `${text.slice(0, limit)}...` : text;
  return JSON.stringify(cut).replace(/[\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, "?");
}

/** Main's commit and the one place the branch leaves it. Throws when there is no single such place. */
export function branchBase(repo, mainRef, tip, called = mainRef) {
  let main;
  try {
    main = git(repo, "rev-parse", "--verify", "--quiet", `${mainRef}^{commit}`).trim();
  } catch {
    throw new Error(`${called} does not exist here, so nothing says what this branch changes. Fetch it first.`);
  }
  const bases = (spawnSync(GIT, ["merge-base", "--all", main, tip], { cwd: repo, encoding: "utf8" }).stdout ?? "").split("\n").filter(Boolean);
  if (bases.length !== 1) throw new Error(`${tip} has ${bases.length || "no"} common starting points with ${called}, not one, so what it changes is not clear. Bring it up to date with main first.`);
  return { main, base: bases[0] };
}

/** Git's raw, NUL-separated diff as `{ path: "mode blob old-mode old-blob" }`: what each changed file became, and was. */
export function rawChanges(raw) {
  const parts = raw.split("\0").filter(Boolean);
  // No prototype, so a file named `__proto__` is an entry like any other.
  const changes = Object.create(null);
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const [oldMode, mode, oldBlob, blob] = parts[i].replace(/^:/, "").split(" ");
    changes[parts[i + 1]] = `${mode} ${blob} ${oldMode} ${oldBlob}`;
  }
  return changes;
}

const changesBetween = (repo, from, to) => rawChanges(git(repo, "diff-tree", "-r", "-z", "--raw", "--no-abbrev", "--no-renames", "--ignore-submodules=none", from, to));

// Files that tell an agent how to behave. A lead that edits one has changed the work.
const STEERS = /(?:^|\/)(?:\.[^/]*(?:\/|$)|(?:agents|claude|gemini|skill|copilot-instructions)(?:\.[^/]*)?\.md$)/i;

/**
 * Whether a file is one the lead may put on a branch without becoming an author of the
 * work: a plain written document in the lead's own paths. A script, a link or an agent's
 * instructions kept in the same folder is work like any other.
 */
export function isLeadNote(file, change, leadPaths) {
  // Both what it is and what it was: removing a script is not a note either. Records made by
  // an older launcher lack the old mode; the commit they are compared with has it.
  const [mode, , oldMode = "000000"] = change.split(" ");
  // An entry that starts with "!" takes files out again: a page of the app's own copy is no note.
  const [out, within] = [leadPaths.filter((glob) => glob.startsWith("!")).map((glob) => glob.slice(1)), leadPaths.filter((glob) => !glob.startsWith("!"))];
  return matchesAny(file, within) && !matchesAny(file, out) && file.endsWith(".md") && !STEERS.test(file) && [mode, oldMode].every((m) => m === "100644" || m === "000000");
}

/**
 * A test for whether both versions in a change are readable text. A version git does not
 * hold here is one only a run's record knows, and the commit it is compared with speaks for
 * itself.
 */
export function plainText(repo, env) {
  const known = new Map();
  const readable = (id) => {
    if (!id || /^0+$/.test(id)) return true;
    if (!known.has(id)) {
      const { status, stdout, error } = spawnSync(GIT, ["cat-file", "blob", id], { cwd: repo, env, maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
      known.set(id, error ? false : status !== 0 || (!stdout.includes(0) && isUtf8(stdout)));
    }
    return known.get(id);
  };
  return (change) => {
    const [, blob, , oldBlob] = change.split(" ");
    return readable(blob) && readable(oldBlob);
  };
}

/** Whether two sets of changes are the same once the lead's own notes are left out. */
export function sameWork(a, b, leadPaths, isText = () => true) {
  const key = (changes) => JSON.stringify(Object.entries(changes).filter(([file, change]) => !(isLeadNote(file, change, leadPaths) && isText(change))).map(([file, change]) => [file, change.split(" ").slice(0, 2)]).sort(([x], [y]) => (x < y ? -1 : 1)));
  return key(a) === key(b);
}

/** Recorded builds and corrections whose finished files are what this commit adds to its parent. */
function buildsOf(repo, commit, parent, records, leadPaths) {
  const tree = treeOf(repo, commit);
  let changes = null;
  return records.filter((r) => {
    if (!["build", "correct"].includes(r.role) || !BUILT.includes(r.outcome) || !r.company || r.start_commit !== parent) return false;
    if (r.content_tree === tree) return true;
    changes ??= changesBetween(repo, parent, commit);
    return Boolean(r.changes) && sameWork(r.changes, changes, leadPaths, plainText(repo));
  });
}

/**
 * Whether a run's files are known to be the builder's alone. A build starts on a clean
 * worktree, so they are. A correction starts on whatever the folder holds, so only one
 * that checked and found nothing extra counts: older launchers did not check.
 */
export const isClean = (r) => r.role === "build" || r.edited_between_runs === false;

/** Who wrote what a run left: its own company, and any whose earlier work it carried over to a new main. */
const authorsIn = (r) => [r.company, ...(r.carried_authors ?? [])];

/** Runs that carry the owner's word on who wrote everything up to and including this commit. */
const statedAt = (commit, records) => records.filter((r) => r.role === "build" && r.earlier_tip === commit && Array.isArray(r.earlier_authors));

/** What a change made of a file. A deletion counts by what was deleted: the result says nothing. */
const versionOf = (file, change) => {
  const [, blob, , oldBlob = ""] = change.split(" ");
  return `${/^0+$/.test(blob) ? `removed ${oldBlob}` : blob} ${file}`;
};

/**
 * What runs that broke their isolation left behind: whole trees, each file's version, each
 * file they deleted, and the runs whose files could not be measured at all. What a clean
 * run also did to the same path is not theirs alone.
 */
function brokenWork(records) {
  const wrote = (r) => Object.entries(r.changes ?? {}).map(([file, change]) => versionOf(file, change));
  const builds = records.filter((r) => ["build", "correct"].includes(r.role));
  const broken = builds.filter((r) => r.outcome === "isolation-failed");
  const files = new Set(broken.flatMap(wrote));
  const trees = new Set(broken.map((r) => r.content_tree).filter(Boolean));
  for (const r of builds) {
    if (!BUILT.includes(r.outcome) || !isClean(r)) continue;
    wrote(r).forEach((key) => files.delete(key));
    trees.delete(r.content_tree);
  }
  return { trees, files, unmeasured: broken.filter((r) => !r.content_tree && r.branch && r.start_commit) };
}

/**
 * Whether a commit holds anything such a run left, all of it or one file. Nobody can
 * accept that work: it has to be made again.
 */
function brokeIsolation(repo, commit, parent, records, { built = false } = {}) {
  const { trees, files, unmeasured } = brokenWork(records);
  // Nothing says what such a run left. So whatever its branch gained after it counts as its
  // work, until a new build has started there, which takes a clean worktree.
  const since = (r) => records.some((b) => b.role === "build" && b.branch === r.branch && b.created > r.created && isAncestor(repo, b.start_commit, parent));
  if (!built && parent && unmeasured.some((r) => isAncestor(repo, r.start_commit, parent) && isAncestor(repo, commit, `refs/heads/${r.branch}`) && !since(r))) return true;
  if (!trees.size && !files.size) return false;
  const tree = treeOf(repo, commit);
  if (!built && trees.has(tree) && !(parent && treeOf(repo, parent) === tree)) return true;
  return Boolean(parent) && Object.entries(changesBetween(repo, parent, commit)).some(([file, change]) => files.has(versionOf(file, change)));
}

/** Every commit between `base` and `tip`, merged ones included, that holds work of such a run. */
export function brokenCommits(repo, base, tip, records) {
  return git(repo, "rev-list", "--parents", `${base}..${tip}`).trim().split("\n").filter(Boolean).map((line) => line.split(" ")).filter(([commit, first]) => brokeIsolation(repo, commit, first, records)).map(([commit]) => commit);
}

const BROKEN = "it holds work from a run that broke out of its isolation";

/**
 * Account for one commit: `{ parent, companies }`, or `why` it cannot be, with `unchecked`
 * when an older launcher left the question open, and `never` when not even the owner's word
 * can let it into a review.
 */
function explain(repo, commit, scope) {
  const found = explainOnce(repo, commit, scope);
  // What git merged by itself came from there. Notes and wording did not, even beside what a
  // sound run left: a compromised run can have written those words.
  if ((!found.why && found.merged) || !brokeIsolation(repo, commit, found.parent, scope.records, { built: !found.why && found.built })) return found;
  return { parent: found.parent, never: true, why: BROKEN };
}

// The line in a commit's message that says the owner approved its exact words. The lead
// writes it, so it proves nothing. It keeps an edit nobody asked about, or one from before
// Wyatt, from passing for an approved one by looking like it.
const APPROVED = /^Owner-approved-wording: \d{4}-\d{2}-\d{2}$/m;

/**
 * Whether a commit changes only wording, all of it in files the owner lets the lead word
 * (`copyPaths`): `{ files, numbers }`, with the files where a number changed. `{ why }` when
 * every file is one of those but the commit is no approved wording edit, and null when it is
 * some other kind of commit.
 */
function wordingOnly(repo, commit, changes, { copyPaths = [], protectedPaths = [] }) {
  const isText = plainText(repo);
  const rest = Object.entries(changes);
  if (!rest.length || !rest.every(([file]) => matchesAny(file, copyPaths))) return null;
  const numbers = [];
  const lines = [];
  for (const [file, change] of rest) {
    const [mode, blob, oldMode, oldBlob] = change.split(" ");
    const no = (why) => ({ why: `it is meant as a wording edit, but in ${printable(file)} ${why}` });
    if (matchesAny(file, protectedPaths)) return no("the lead may not edit: the settings keep it read-only or for the owner to merge");
    const wrong = STEERS.test(file) ? "it tells an agent how to behave" : notCopyFile(file);
    if (wrong) return no(`the lead may not edit: ${wrong}`);
    if (mode !== "100644" || oldMode !== "100644") return no("the file is added, removed or changes its type");
    if (!isText(change)) return no("the text is not UTF-8");
    const text = (id) => git(repo, "cat-file", "blob", id);
    const { why, numbers: moved, lines: changed } = compareWording(text(oldBlob), text(blob));
    if (why) return no(why);
    if (moved) numbers.push(file);
    lines.push(...changed.map((line) => ({ file, ...line })));
  }
  if (!APPROVED.test(git(repo, "log", "-1", "--format=%B", commit).replaceAll("\r", ""))) return { why: "it changes only wording, but its message has no line `Owner-approved-wording: <date>`, so nothing says the owner approved these words" };
  return { files: rest.map(([file]) => file), numbers, lines };
}

function explainOnce(repo, commit, { main, records, leadPaths, copyPaths, protectedPaths }) {
  const [, ...parents] = git(repo, "rev-list", "--parents", "-n", "1", commit).trim().split(" ");
  const parent = parents[0];
  if (parents.length === 1) {
    const builds = buildsOf(repo, commit, parent, records, leadPaths);
    const clean = builds.filter(isClean);
    if (clean.length) return { parent, built: true, companies: clean.flatMap(authorsIn), stated: clean.filter((r) => r.carried_authors_stated).map((r) => r.id) };
    if (builds.some((r) => r.edited_between_runs)) return { parent, built: true, edited: true, why: "someone changed the builder's files between its runs" };
    if (builds.length) return { parent, built: true, unchecked: true, why: "it comes from a correction that never checked whether someone changed the files between the builder's runs" };
    const changes = changesBetween(repo, parent, commit);
    if (Object.entries(changes).every(([file, change]) => isLeadNote(file, change, leadPaths) && plainText(repo)(change))) return { parent, companies: [] };
    const wording = wordingOnly(repo, commit, changes, { copyPaths, protectedPaths });
    if (wording) return wording.why ? { parent, why: wording.why } : { parent, companies: [], wording };
    return { parent, why: "it is not what a recorded builder run left" };
  }
  if (parents.length === 2 && isAncestor(repo, parents[1], main)) {
    return handMerged(repo, commit, parents) ? { parent, why: "it updates the branch from main but also holds edits of its own" } : { parent, merged: true, companies: [] };
  }
  return { parent, never: true, why: parents.length ? "it merges work that is not on main" : "it has no parent" };
}

/** Whether a merge differs from what git makes of its two parents alone: a conflict someone settled, or an edit. */
function handMerged(repo, commit, parents) {
  const objects = mkdtempSync(path.join(tmpdir(), "wyatt-merge-"));
  try {
    const real = path.resolve(repo, git(repo, "rev-parse", "--git-path", "objects").trim());
    const env = { ...process.env, GIT_OBJECT_DIRECTORY: objects, GIT_ALTERNATE_OBJECT_DIRECTORIES: [real, process.env.GIT_ALTERNATE_OBJECT_DIRECTORIES].filter(Boolean).join(path.delimiter) };
    const merged = spawnSync(GIT, ["merge-tree", "--write-tree", "--no-messages", ...parents], { cwd: repo, env, encoding: "utf8" });
    return merged.status !== 0 || merged.stdout.trim() !== treeOf(repo, commit);
  } finally {
    rmSync(objects, { recursive: true, force: true, maxRetries: 3 });
  }
}

/**
 * Walk from `tip` back to main and account for each commit. `records` are this project's
 * run records. Each commit must be one of:
 *   - the last of the earlier commits, when the owner said which companies wrote them;
 *   - what a recorded build or correction left, on the commit it started from, with
 *     nothing added outside `leadPaths` (briefs and decision records, as `.md` files);
 *   - the lead's own, touching only `leadPaths`;
 *   - the lead's own, changing only wording the owner approved, in files listed for that;
 *   - an update from main whose result is what git produces by itself, with no edits.
 * Anything else comes back with `why`. The owner's word covers everything below it, so the
 * walk ends there, with `earlier` set.
 */
function* walk(repo, tip, { leadPaths = [], ...rest }) {
  const scope = { leadPaths, ...rest };
  const { main, records } = scope;
  let commit = tip;
  while (commit && !isAncestor(repo, commit, main)) {
    const word = statedAt(commit, records);
    if (word.length) {
      // More than one statement about the same commit: every company named counts.
      yield { commit, earlier: true, companies: word.flatMap((r) => r.earlier_authors), stated: word.map((r) => r.id) };
      return;
    }
    const found = explain(repo, commit, scope);
    yield { commit, ...found };
    commit = found.parent;
  }
}

/** Every author since main, or the first commit nobody can account for, as `unexplained`. */
export function traceAuthors(repo, tip, scope) {
  const companies = new Set();
  const stated = [];
  let unexplained = null;
  for (const { commit, why, unchecked, companies: wrote, stated: carriedIn = [] } of walk(repo, tip, scope)) {
    if (why) {
      unexplained = { commit, why, ...(unchecked ? { unchecked } : {}) };
      break;
    }
    stated.push(...carriedIn);
    wrote.forEach((company) => companies.add(company));
  }
  return { companies: [...companies].sort(), stated, unexplained };
}

/**
 * The whole branch, not only up to the first problem: every company known to have written
 * some of it, every commit nobody can account for, and `others`, the commits that are not
 * plainly the `builder` company's, with the files each one changed.
 */
export function surveyAuthors(repo, tip, { base, builder, ...scope }) {
  const companies = new Set();
  const stated = [];
  const unexplained = [];
  const others = [];
  const wordings = [];
  for (const { commit, wording, parent, why, never, earlier, companies: wrote = [], stated: carriedIn = [] } of walk(repo, tip, scope)) {
    stated.push(...carriedIn);
    wrote.forEach((company) => companies.add(company));
    if (wording) wordings.push({ commit, ...wording });
    if (why) unexplained.push({ commit, why, ...(never ? { never } : {}) });
    // The owner's word says who wrote the older commits. It clears nothing else about them.
    if (earlier) {
      for (const older of brokenCommits(repo, base, commit, scope.records)) unexplained.push({ commit: older, why: BROKEN, never: true });
    }
    if (!why && wrote.every((company) => company === builder)) continue;
    const from = earlier ? base : parent;
    others.push({ commit, earlier: Boolean(earlier), why: why ?? null, companies: [...new Set(wrote)].sort(), files: from ? Object.keys(changesBetween(repo, from, commit)) : [] });
  }
  return { companies: [...companies].sort(), stated, unexplained, others, wordings };
}

/** Companies Wyatt's own records already tie to commits between `base` and `tip`, each with one such commit. */
export function recordedAuthors(repo, base, tip, records, leadPaths = []) {
  const found = new Map();
  for (const line of git(repo, "rev-list", "--parents", `${base}..${tip}`).trim().split("\n").filter(Boolean)) {
    const [commit, ...parents] = line.split(" ");
    for (const r of statedAt(commit, records)) r.earlier_authors.forEach((company) => found.set(company, commit));
    if (parents.length === 1) for (const r of buildsOf(repo, commit, parents[0], records, leadPaths)) authorsIn(r).forEach((company) => found.set(company, commit));
  }
  return found;
}

/**
 * A commit up to `tip` that came after Wyatt started building on this branch and is not the
 * builder's: the lead wrote it, or let it in. The owner's word is for work from before
 * Wyatt, so it may not leave the lead's company out here.
 */
export function leadCommit(repo, tip, { leadPaths = [], ...rest }) {
  const scope = { leadPaths, ...rest };
  const { main, records } = scope;
  const builds = records.filter((r) => ["build", "correct"].includes(r.role) && r.start_commit);
  const onBranch = (r) => r.branch && isAncestor(repo, tip, `refs/heads/${r.branch}`);
  // Being built on top of a run's start is not enough: a branch stacked on that one is too.
  const after = (r, commit, parent) =>
    (isAncestor(repo, r.start_commit, parent) && onBranch(r)) || (Boolean(r.earlier_tip) && isAncestor(repo, r.earlier_tip, parent) && isAncestor(repo, commit, r.start_commit));
  let unexplained = null;
  let commit = tip;
  while (commit && !isAncestor(repo, commit, main) && !statedAt(commit, records).length) {
    const { parent, why, unchecked, edited, built } = explain(repo, commit, scope);
    // What the builder left names its own branch, whatever the branch is called now.
    if (built && unexplained) return unexplained;
    if (why && !unchecked) {
      if (edited || (parent && builds.some((r) => after(r, commit, parent)))) return { commit, why };
      unexplained ??= { commit, why };
    }
    commit = parent;
  }
  return null;
}

/** Whether `commit` is a merge somebody edited by hand, such as by settling a conflict. */
export function isHandMerged(repo, commit) {
  const [, ...parents] = git(repo, "rev-list", "--parents", "-n", "1", commit).trim().split(" ");
  return parents.length === 2 && handMerged(repo, commit, parents);
}

const NAMES = [
  [/claude|anthropic/i, "anthropic"],
  [/codex|openai|chatgpt|\bgpt-/i, "openai"],
  [/gemini|antigravity|google-labs/i, "google"],
  [/\bgrok\b|\bxai\b/i, "xai"],
];

/** Commits between `base` and `tip` whose author line or credits name an AI company. */
export function namedCompanies(repo, base, tip) {
  const text = git(repo, "log", "-z", "--format=%H%x1f%an <%ae> %(trailers:key=Co-authored-by,valueonly,separator=%x2C)%x1f%s", `${base}..${tip}`);
  return text.split("\0").filter(Boolean).flatMap((entry) => {
    const [commit, credits, subject] = entry.split("\x1f");
    return NAMES.filter(([pattern]) => pattern.test(credits)).map(([, company]) => ({ commit, company, subject }));
  });
}
