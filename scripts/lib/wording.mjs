// Whether a change to a page-copy file changes only the words people read.
//
// The owner can name content files whose wording the lead may edit itself
// (`lead_copy_paths`). A program cannot tell whether new words are true, or whether the owner
// asked for them. It can tell that nothing except plain words moved. So this is a list of
// what may change, not of what may not: words made of letters, in the prose of a Markdown
// page. Everything else must stay the same, in the same order. Anything it is unsure about is
// not a wording edit, and goes to the builder like any other change.

const TESTS = /(?:^|\/)(?:__)?(?:tests?|specs?|fixtures|snapshots)(?:__)?\/|\.(?:test|spec)\.[^/]+$/i;
const LEGAL = /privacy|legal|terms|\btos\b|eula|compliance|cookie|gdpr|ccpa|dsgvo|impressum|licen[cs]e|refund|returns|warranty|liability|disclaimer|consent|agreement|polic(?:y|ies)/i;
// Wording somebody can be held to, wherever it stands: a page of ordinary copy can hold some.
const BINDING = /\b(?:priva(?:te|cy)|personal (?:data|information)|cookies?|consent\w*|i (?:do not |don't )?(?:agree|accept)|by (?:clicking|using|signing|continuing|placing|ordering)|agree(?:ment|ing|s)?|terms|conditions|legal(?:ly)?|liab(?:le|ility)|warrant(?:y|ies)|guarantee[ds]?|refund\w*|gdpr|ccpa|licen[cs]\w+|opt(?:ing)?[ -](?:in|out)|tracking|unsubscribe|copyright|trademark)\b/i;
// eslint-disable-next-line no-control-regex
const HIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0]/;

/** Why the lead may not edit this file's wording even though it is on the owner's list, or null. */
export function notCopyFile(file) {
  if (!/\.md$/i.test(file)) return "it is not a Markdown page (.md)";
  if (TESTS.test(file)) return "it is a test, or belongs to one";
  if (LEGAL.test(file)) return "its name says it holds legal or privacy wording";
  return null;
}

// Pieces that are taken whole, in the order they are tried: code, placeholders, tags, math,
// links and images with where they go, references, addresses, and escapes. A bracket pair
// that is not a link's text names something defined elsewhere, so it stays whole too.
const WHOLE = /`+[^`]*`+|!?\[[^\]]*\]\[\]|\{\{.*?\}\}|\{%.*?%\}|\$?\{[^}]*\}|%\([^)]*\)[a-z]|<[^>]*>|\$[^$\s\d][^$]*\$|\]\([^)]*\)|\]\[[^\]]*\]|!\[(?=[^\]]*\][([])|\[(?=[^\]]*\][([])|!?\[[^\]]*\]|\bhttps?:\/\/[^\s<>)]*[^\s<>).,;:!?'"]|\bwww\.[^\s<>)]*[^\s<>).,;:!?'"]|\bmailto:[^\s<>)]*[^\s<>).,;:!?'"]|[^\s<>()]+@[^\s<>()]+\.\w+|&#?\w+;|\\.|\|/g;
const WORD = /^[\p{L}\p{M}]+(?:['\u2019\-\u2010-\u2015][\p{L}\p{M}]+)*$/u;
const DASH = /^[-\u2010-\u2015\u2026]+$/;
// A number with its sign, currency and unit: `$25`, `-3`, `10%`, `$19.99/month`, `9am`.
const NUMBER = /^[-+\u2212~]?\p{Sc}?[-+\u2212]?\p{N}[\p{N}.,:/\u2010-\u2015-]*(?:\p{Sc}|%|[\p{L}\p{M}]{1,12})?(?:\/[\p{L}\p{M}]+)?$|^\p{Sc}$/u;
const LEAD_IN = /^\s*(?:(?:[-*+]|#{1,6}|>|\d+[.)])\s+)*/;
// A line that begins with one of these is a directive or a definition in some page builder.
const DIRECTIVE = /^(?::{2,}|!{3}|\?{3}|[@<{%$|]|\[\[|\[[^\]]*\]:|\.\.|=>)/;
const FENCE = /^[\s>]*(?:(?:[-*+]|\d+[.)])\s+)*(`{3,}|~{3,})/;
// Elements whose content is not prose, or not certainly.
const RAW = "script|style|pre|code|textarea|template|svg|math|noscript|iframe|object|select|option|button|title|head";

/** What a line holds besides plain words, in order, and its numbers with the words beside them. */
function parts(line) {
  const lead = line.match(LEAD_IN)[0];
  const fixed = [lead, line.match(/\s*$/)[0]];
  const pieces = [];
  let last = 0;
  const body = line.slice(lead.length);
  const words = (text) => pieces.push(...text.split(/\s+/).filter(Boolean).map((chunk) => ({ chunk })));
  for (const match of body.matchAll(WHOLE)) {
    words(body.slice(last, match.index));
    pieces.push({ whole: match[0] });
    last = match.index + match[0].length;
  }
  words(body.slice(last));
  const kept = [];
  for (const { whole, chunk } of pieces) {
    if (whole !== undefined) {
      fixed.push(whole);
      kept.push("");
      continue;
    }
    // Emphasis around a word stays. Ordinary punctuation around it may change with the words.
    const [, before, core, after] = chunk.match(/^([*_~("'\u2018\u201c\u00ab\u00bf\u00a1]*)(.*?)([*_~)"'\u2019\u201d\u00bb.,;:!?\u2026]*)$/su);
    const marks = (text) => text.replace(/[^*_~]/g, "");
    if (marks(before)) fixed.push(marks(before));
    if (NUMBER.test(core)) kept.push({ number: core });
    else {
      if (core && !WORD.test(core) && !DASH.test(core)) fixed.push(core);
      kept.push(core);
    }
    if (marks(after)) fixed.push(marks(after));
  }
  const beside = (piece) => (typeof piece === "object" ? piece.number : (piece ?? ""));
  return {
    fixed: JSON.stringify(fixed),
    // With its neighbours, because `$25 a month` and `$25 a year` hold the same number.
    numbers: JSON.stringify(kept.flatMap((piece, i) => (typeof piece === "object" ? [[beside(kept[i - 1]), piece.number, beside(kept[i + 1]), beside(kept[i + 2])]] : []))),
  };
}

/** Whether a tag, a placeholder or an element that holds no prose is still open where this text ends. */
function stillOpen(text) {
  if (text.lastIndexOf("{") > text.lastIndexOf("}")) return true;
  if (text.lastIndexOf("<!--") > text.lastIndexOf("-->")) return true;
  const tag = [...text.matchAll(/<[a-z/!?]/gi)].at(-1);
  if (tag && !text.slice(tag.index).includes(">")) return true;
  return RAW.split("|").some((name) => {
    const count = (pattern) => (text.match(new RegExp(pattern, "gi")) ?? []).length;
    return count(`<${name}\\b[^>]*(?<!/)>`) > count(`</${name}\\s*>`);
  });
}

/** Every line of a page, marked with why it is not prose, and the headings it stands under. */
function readPage(text) {
  const lines = text.split("\n");
  let fence = null;
  // Settings at the top of a page: between marks, or plain `name: value` lines.
  let front = /^(?:---|\+\+\+|;;;)\s*$/.test(lines[0]) ? lines[0].trim() : /^\ufeff?[\w-][\w -]*:(?:\s|$)/.test(lines[0]) ? "lines" : null;
  const headings = [];
  let before = "";
  return lines.map((line, i) => {
    let not = null;
    if (front) {
      not = "the settings at the top of the page";
      if (front === "lines" ? !line.trim() : i > 0 && line.trim() === front) front = null;
    } else {
      const mark = line.match(FENCE)?.[1];
      if (fence !== null || mark) not = "code";
      if (fence === null) fence = mark ?? null;
      else if (mark?.startsWith(fence)) fence = null;
      if (!not && /^(?: {4}|\t| {1,3}\t)/.test(line)) not = "code, or a deeply indented line that can't be told from it";
      if (!not && new RegExp(`</?(?:${RAW})\\b`, "i").test(line)) not = "HTML that holds more than prose";
      if (!not && stillOpen(before)) not = "HTML, a comment or a template that is still open";
      if (!not && DIRECTIVE.test(line.slice(line.match(LEAD_IN)[0].length))) not = "a directive, a table or a definition";
      if (!not && /^\s*[-=*_+\s]+$/.test(line) && line.trim()) not = "a rule or a heading's underline";
      const heading = !not && line.match(/^\s*(#{1,6})\s+(.*)$/);
      if (heading) headings.splice(0, headings.length, ...headings.filter((h) => h.level < heading[1].length), { level: heading[1].length, text: heading[2] });
    }
    if (not !== "code") before += `${line}\n`;
    return { line, not, under: headings.map((h) => h.text).join("\n") };
  });
}

/**
 * Compare two versions of a content file. Returns `{ why }` when more than wording changed,
 * otherwise `{ numbers }`, true when a number, or what is counted beside it, did: the owner
 * must have given that fact.
 */
export function compareWording(before, after) {
  const [old, now] = [readPage(before), readPage(after)];
  if (old.length !== now.length) return { why: `it has ${now.length} lines where it had ${old.length}` };
  let numbers = false;
  let changed = false;
  for (const [i, to] of now.entries()) {
    const from = old[i];
    const at = `line ${i + 1} changes`;
    // An edit further up must not turn this line into something else.
    if (from.line === to.line && from.not === to.not) continue;
    changed = true;
    const not = from.not ?? to.not;
    if (not) return { why: `${at} ${not}` };
    if (HIDDEN.test(to.line.replace(/\r$/, ""))) return { why: `${at} to hold an invisible character` };
    if ([from, to].some(({ line, under }) => BINDING.test(line.replaceAll("\u2019", "'")) || BINDING.test(under))) return { why: `${at} what reads as legal, privacy or consent wording` };
    if (!from.line.trim() !== !to.line.trim()) return { why: `${at} an empty line` };
    const [a, b] = [parts(from.line), parts(to.line)];
    if (a.fixed !== b.fixed) return { why: `${at} more than plain words: a placeholder, a link, markup, a symbol or a name with one in it` };
    if (a.numbers !== b.numbers) numbers = true;
  }
  return changed ? { numbers } : { why: "its text is the same" };
}
