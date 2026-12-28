// Whether a change to a page-copy file changes only the words people read.
//
// The owner can name content files whose wording the lead may edit itself
// (`lead_copy_paths`). A program cannot tell whether new words are true, or whether the owner
// asked for them. It can tell that nothing except plain words moved. So this is a list of
// what may change, not of what may not: on each line, one run of plain words and numbers, in the
// prose of a Markdown page. Every other character of the line stays exactly as it was.
// Anything it is unsure about is not a wording edit, and goes to the builder.

const TESTS = /(?:^|\/)(?:__)?(?:tests?|specs?|fixtures|snapshots)(?:__)?\/|\.(?:test|spec)\.[^/]+$/i;
const LEGAL = /privacy|legal|terms|\btos\b|eula|compliance|cookie|gdpr|ccpa|dsgvo|impressum|licen[cs]e|refund|returns|warranty|liability|disclaimer|consent|agreement|polic(?:y|ies)/i;
// Wording somebody can be held to, wherever it stands: a page of ordinary copy can hold some.
const BINDING = /\b(?:priva(?:te|cy)|personal (?:data|information)|cookies?|consent\w*|i (?:do not |don't )?(?:agree|accept|authori[sz]e|allow|confirm)|by (?:clicking|using|signing|continuing|placing|ordering)|agree(?:ment|ing|s)?|authori[sz]\w*|(?:sell|share|store|keep|collect|use) your|your (?:e-?mail|card|account|address|data|details)|recurring|auto-?renew\w*|cancel\w*|terms|conditions|legal(?:ly)?|liab(?:le|ility)|warrant(?:y|ies)|guarantee[ds]?|refund\w*|gdpr|ccpa|licen[cs]\w+|opt(?:ing)?[ -](?:in|out)|tracking|(?:un)?subscri\w+|marketing|copyright|trademark)\b/i;
// eslint-disable-next-line no-control-regex
const HIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0]/;

/** Why the lead may not edit this file's wording even though it is on the owner's list, or null. */
export function notCopyFile(file) {
  if (!/\.md$/i.test(file)) return "it is not a Markdown page (.md)";
  if (TESTS.test(file)) return "it is a test, or belongs to one";
  if (LEGAL.test(file)) return "its name says it holds legal or privacy wording";
  return null;
}

const WORD = /^["'(\u2018\u201c\u00ab\u00bf\u00a1]*[\p{L}\p{M}]+(?:['\u2019\-\u2010-\u2015][\p{L}\p{M}]+)*["')\u2019\u201d\u00bb.,;:!?\u2026]*$/u;
const DASH = /^[-\u2013\u2014\u2026]$/;
// A number with its sign, currency and unit: `$25`, `-3`, `10%`, `$19.99/month`, `9am`.
const NUMBER = /^[("']*[-+\u2212~]?\p{Sc}?[-+\u2212]?\p{N}[\p{N}.,:/\u2010-\u2015-]*(?:\p{Sc}|%|[\p{L}\p{M}]{1,12})?(?:\/[\p{L}\p{M}]+)?["').,;:!?]*$|^\p{Sc}$/u;
const LEAD_IN = /^\s*(?:(?:[-*+]|#{1,6}|>|\d+[.)])\s+)*/;
// A line that begins with one of these is a directive, a quotation or a definition.
const DIRECTIVE = /^(?::{2,}|!{3}|\?{3}|[@<%|>]|\$(?!\p{N})|\{(?!\{?\s*[\w.]+\s*\}?\})|\[\[|\[[^\]]*\]:|\[[ xX]\]|\.\.|=>)/u;
const FENCE = /^[\s>]*(?:(?:[-*+]|\d+[.)])\s+)*(`{3,}|~{3,})/;
const RULE = /^\s*[-=*_+\s]+$/;
// Elements whose content is not prose, or not certainly.
const RAW = "script|style|pre|code|textarea|template|svg|math|noscript|iframe|object|select|option|button|title|head|label|form";
// A page that a program fills in before anyone sees it can hold code anywhere.
const PROGRAM = /<%|<\?|\{%|\{#|\{\{\s*[^\w\s.]|^(?:import|export)\s/m;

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

/** Whether a paragraph's text up to some point leaves a link, a bracket or code open there. */
function insideMarkup(text) {
  const count = (char) => text.split(char).length - 1;
  return count("`") % 2 === 1 || count("[") > count("]") || /\][([][^)\]]*$|\]\((?:[^()]|\([^()]*\))*$/.test(text) || /<[^>]*$/.test(text) || count("{") > count("}") || /\]:\s*$/.test(text);
}

/** Every line of a page, marked with why it is not prose, and the headings it stands under. */
function readPage(text) {
  const lines = text.replace(/^\ufeff/, "").split("\n");
  let fence = null;
  // Settings at the top of a page: between marks, or plain `name: value` lines.
  const opens = lines[0].match(/^(-{3}|\+{3}|;{3})/)?.[1];
  let front = opens ?? (/^\s*\{\s*(?:"|$)/.test(lines[0]) ? "}" : /^[\w-][\w -]*:(?:\s|$)/.test(lines[0]) ? "lines" : null);
  const headings = [];
  let before = "";
  let paragraph = "";
  const enter = (level, words) => headings.splice(0, headings.length, ...headings.filter((h) => h.level < level), { level, words });
  // A table, or a heading marked by the line under it, is known only from the lines around.
  const blockOf = (i) => {
    let [from, to] = [i, i];
    while (from > 0 && lines[from - 1].trim()) from--;
    while (to < lines.length - 1 && lines[to + 1].trim()) to++;
    return lines.slice(from, to + 1);
  };
  return lines.map((line, i) => {
    let not = null;
    const start = paragraph;
    if (front) {
      not = "the settings at the top of the page";
      if (front === "lines" ? !line.trim() : i > 0 && line.trim().startsWith(front)) front = null;
    } else {
      const mark = line.match(FENCE)?.[1];
      if (fence !== null || mark) not = "code";
      if (fence === null) fence = mark ?? null;
      else if (mark?.startsWith(fence)) fence = null;
      const lead = line.match(LEAD_IN)[0];
      const under = lines[i + 1] !== undefined && /^\s{0,3}(?:-+|=+)\s*$/.test(lines[i + 1]) && line.trim();
      const hash = !not && line.match(/^\s*(#{1,6})\s+(.*)$/);
      if (!not && /^(?: {4}|\t| {1,3}\t)/.test(line)) not = "code, or a deeply indented line that can't be told from it";
      if (!not && new RegExp(`</?(?:${RAW})\\b`, "i").test(line)) not = "HTML that holds more than prose";
      if (!not && stillOpen(before)) not = "HTML, a comment or a template that is still open";
      if (!not && (hash || under)) not = "a heading, which links may point to";
      if (!not && (lead.includes(">") || DIRECTIVE.test(line.slice(lead.length)))) not = "a directive, a quotation, a tick box or a definition";
      if (!not && RULE.test(line) && line.trim()) not = "a rule or a heading's underline";
      if (!not && line.trim() && blockOf(i).some((other) => other.includes("|"))) not = "a table";
      if (hash) enter(hash[1].length, hash[2]);
      else if (under && fence === null) enter(/=/.test(lines[i + 1]) ? 1 : 2, line);
    }
    if (not !== "code") before += `${line}\n`;
    paragraph = line.trim() ? `${paragraph}${line}\n` : "";
    return { line, not, start, under: headings.map((h) => h.words).join("\n") };
  });
}

/** The part of two versions of a line that differs, as whole words, and what stands before it. */
function changedPart(a, b) {
  const [x, y] = [a.split(/(\s+)/), b.split(/(\s+)/)];
  let from = 0;
  while (from < Math.min(x.length, y.length) && x[from] === y[from]) from++;
  let end = 0;
  while (end < Math.min(x.length, y.length) - from && x.at(-1 - end) === y.at(-1 - end)) end++;
  return { before: x.slice(0, from).join(""), was: x.slice(from, x.length - end), now: y.slice(from, y.length - end) };
}

/**
 * Compare two versions of a content file. Returns `{ why }` when more than wording changed,
 * otherwise `{ numbers, lines }`: whether a line that changed holds a number or an amount,
 * which the owner must have given, and each changed line as it was and as it is.
 */
export function compareWording(before, after) {
  if (PROGRAM.test(before) || PROGRAM.test(after)) return { why: "the page holds template code, so what is prose in it can't be told" };
  if (before.startsWith("\ufeff") !== after.startsWith("\ufeff")) return { why: "an invisible character at its start changes" };
  const [old, now] = [readPage(before), readPage(after)];
  if (old.length !== now.length) return { why: `it has ${now.length} lines where it had ${old.length}` };
  const lines = [];
  for (const [i, to] of now.entries()) {
    const from = old[i];
    const at = `line ${i + 1} changes`;
    // An edit further up must not turn this line into something else.
    if (from.line === to.line && from.not === to.not) continue;
    const not = from.not ?? to.not;
    if (not) return { why: `${at} ${not}` };
    if (HIDDEN.test(to.line.replace(/\r$/, ""))) return { why: `${at} to hold an invisible character` };
    if ([from, to].some(({ line, under }) => BINDING.test(line.replaceAll("\u2019", "'")) || BINDING.test(under))) return { why: `${at} what reads as legal, privacy or consent wording` };
    const part = changedPart(from.line, to.line);
    const more = { why: `${at} more than plain words: a placeholder, a link, markup, a symbol, a space at an end or a name with a symbol in it` };
    if (!from.line.trim() || !to.line.trim() || from.line.match(LEAD_IN)[0] !== to.line.match(LEAD_IN)[0]) return more;
    if (![...part.was, ...part.now].every((word) => !word.trim() || WORD.test(word) || NUMBER.test(word) || DASH.test(word))) return more;
    if (insideMarkup(from.start + part.before) || insideMarkup(to.start + part.before)) return { why: `${at} the inside of a link, code or a placeholder` };
    if (from.line.match(/\s*$/)[0] !== to.line.match(/\s*$/)[0] || from.line.match(/^\s*/)[0] !== to.line.match(/^\s*/)[0]) return more;
    lines.push({ at: i + 1, was: from.line.trim(), now: to.line.trim() });
  }
  if (!lines.length) return { why: "its text is the same" };
  return { numbers: lines.some(({ was, now: is }) => /[\p{N}\p{Sc}]/u.test(was + is)), lines };
}
