// Whether a change to a page-copy file changes only the words people read.
//
// The owner can name content files whose wording the lead may edit itself
// (`lead_copy_paths`). Nothing can tell from a diff that the owner asked for the new words,
// but a program can tell that nothing except words moved: the same lines, labels,
// placeholders, links and markup. Anything it is unsure about is not a wording edit, and
// goes to the builder like any other change.

const EXTENSIONS = /\.(?:md|markdown|txt|json|ya?ml)$/i;
const TESTS = /(?:^|\/)(?:__)?(?:tests?|specs?|fixtures|snapshots)(?:__)?\/|\.(?:test|spec)\.[^/]+$/i;
const LEGAL = /privacy|legal|terms|compliance|cookie|gdpr|licen[cs]e|refund|disclaimer|consent|policy|policies/i;
// eslint-disable-next-line no-control-regex
const HIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/;

/** Why the lead may not edit this file's wording even though it is on the owner's list, or null. */
export function notCopyFile(file) {
  if (!EXTENSIONS.test(file)) return "it is not a plain content file (.md, .txt, .json, .yml or .yaml)";
  if (TESTS.test(file)) return "it is a test, or belongs to one";
  if (LEGAL.test(file)) return "its name says it holds legal or privacy wording";
  return null;
}

// What must stay as it is, in the order the patterns are tried: placeholders and tags,
// links and addresses, file names and code, escapes, and marks that markup is made of.
const FIXED = /\{\{[^}]*\}\}|\$?\{[^}]*\}|%(?:\d+\$)?[sdif@]|<[^>]*>|\]\([^)]*\)|\[[^\]]*\]:\s*\S+|\bhttps?:\/\/\S+|\bwww\.\S+|\bmailto:\S+|\S+@\S+\.\w+|`[^`]*`|(?<!\S)\/[\w/-]+|&#?\w+;|\\.|["{}[\]<>|`=$\\*_~^]/g;
const NUMBER = /\d+(?:[.,:/-]\d+)*/g;
// A label, such as `title:`, `"title":` or `- label:`, with what stands before it.
const LABEL = /^(\s*(?:[-*+]\s+)?(?:"(?:[^"\\]|\\.)*"|'[^']*'|[\w.$-]+)\s*:)(?=\s|$)(.*)$/;
const LEAD_IN = /^\s*(?:(?:[-*+]|#{1,6}|>|\d+[.)])\s+)*/;

/** The parts of a line that are not wording, and its numbers. */
function parts(line) {
  const label = line.match(LABEL);
  const rest = label ? label[2] : line;
  const value = rest.trim().replace(/,$/, "").replace(/^(["'])(.*)\1$/, "$2");
  return {
    // One bare word after a label is a setting as often as it is wording.
    fixed: JSON.stringify([label ? label[1] : line.match(LEAD_IN)[0], label && !/\s/.test(value) ? value : null, (rest.match(FIXED) ?? []).sort(), /,\s*$/.test(rest), line.endsWith("\r"), line.trim() === ""]),
    numbers: JSON.stringify((rest.replace(FIXED, " ").match(NUMBER) ?? []).sort()),
  };
}

/**
 * Compare two versions of a content file. Returns `{ why }` when more than wording changed,
 * otherwise `{ numbers }`, true when a number did: the owner must have given that fact.
 */
export function compareWording(before, after) {
  const [old, now] = [before.split("\n"), after.split("\n")];
  if (old.length !== now.length) return { why: `it has ${now.length} lines where it had ${old.length}` };
  let numbers = false;
  let fence = null;
  let changed = false;
  for (const [i, line] of now.entries()) {
    const mark = old[i].match(/^\s*(`{3,}|~{3,})/)?.[1];
    const inCode = fence !== null || Boolean(mark);
    if (fence === null) fence = mark ?? null;
    else if (mark?.startsWith(fence)) fence = null;
    if (line === old[i]) continue;
    changed = true;
    const at = `line ${i + 1} changes`;
    if (inCode || /^\s*(`{3,}|~{3,})/.test(line) || /^(?: {4}|\t)/.test(old[i]) !== /^(?: {4}|\t)/.test(line)) return { why: `${at} code` };
    if (HIDDEN.test(line.replace(/\r$/, ""))) return { why: `${at} to hold an invisible character` };
    const [a, b] = [parts(old[i]), parts(line)];
    if (a.fixed !== b.fixed) return { why: `${at} more than wording: a label, a placeholder, a link, markup or a setting` };
    if (a.numbers !== b.numbers) numbers = true;
  }
  return changed ? { numbers } : { why: "its text is the same" };
}
