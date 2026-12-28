// The text a reviewer with no tools reads (scripts/lib/material.mjs), built from real git
// commits. Each test name says what breaking it looks like.

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { approvalLine, approvedLines, composeWork, identify, inspect, proveComplete, quoted, rebuild, sortEntries, judgeReading, workPrompt, markPatch, readShare, shownText } from "../scripts/lib/material.mjs";
import { compareWording, notCopyFile } from "../scripts/lib/wording.mjs";
import { git, tempDir } from "./helpers/temp-repo.mjs";

const NONE = { branch: "b", approved: new Map() };

/** A repository with one commit per set of files; null deletes a file. */
function history(t, ...steps) {
  const dir = tempDir("wyatt-material-");
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  git(dir, "init", "-q", "-b", "main");
  for (const [key, value] of [["user.name", "T"], ["user.email", "t@example.invalid"], ["core.autocrlf", "false"], ["core.fileMode", "false"], ["commit.gpgsign", "false"]]) git(dir, "config", key, value);
  const commits = steps.map((step) => {
    for (const [file, content] of Object.entries(step.files ?? step)) {
      const full = path.join(dir, file);
      rmSync(full, { force: true });
      if (content === null) continue;
      mkdirSync(path.dirname(full), { recursive: true });
      writeFileSync(full, content);
    }
    git(dir, "add", "-A");
    // Modes and links go straight into the index, so they work on Windows too.
    for (const [mode, file, blob] of step.index ?? []) git(dir, "update-index", "--add", "--cacheinfo", `${mode},${blob ?? git(dir, "rev-parse", `:${file}`)},${file}`);
    git(dir, "commit", "-q", "--allow-empty", "-m", "step");
    return git(dir, "rev-parse", "HEAD");
  });
  return { dir, commits };
}

const prompt = (dir, from, to, extra = {}) => workPrompt(dir, sortEntries(inspect(dir, from, to), { ...NONE, ...extra }), { from, to, branch: "b", instructions: "Review it.", limit: 1_500_000, ...extra });

const HARD = {
  "bom.txt": ["\ufeffone\n", "\ufefftwo\n"],
  "bom-gone.txt": ["\ufeffsame\n", "same\n"],
  "crlf.txt": ["a\r\nb\r\n", "a\r\nc\r\n"],
  "cr.txt": ["a\rb", "a\rc"],
  "no-end.txt": ["a\nb", "a\nb\n"],
  "no-end-either.txt": ["a\nb", "a\nc"],
  "end-lost.txt": ["a\nb\n", "a\nb"],
  "emptied.txt": ["a\n", ""],
  "filled.txt": ["", "a"],
  "blank-lines.txt": ["\n\n\na\n\n", "\n\nb\n\n\n"],
  "patch-like.txt": ["--- a\n+++ b\n@@ -1 +1 @@\n\\ No newline at end of file\n", "diff --git a/x b/x\n--- a\n@@ -9 +9 @@\n"],
  "separators.txt": ["a\u2028b\u0085c\fd\n", "a\u2028b\u0085c\fe\n"],
  "added.txt": [null, "new, no newline"],
  "added-empty.txt": [null, ""],
  "deleted.txt": ["old\n", null],
  "deleted-bom.txt": ["\ufeffold", null],
  "sp ace/\u00fcn\u00ef.txt": ["a\n", "b\n"],
  "one-line.js": [`x="${"\u{1f600}ab".repeat(120_000)}"`, `y="${"\u{1f600}ab".repeat(120_000)}"`],
};

test("every version of every file can be rebuilt exactly from the text (fails if a byte is lost, whatever the file holds)", (t) => {
  const { dir, commits } = history(t, Object.fromEntries(Object.entries(HARD).map(([f, [a]]) => [f, a])), Object.fromEntries(Object.entries(HARD).map(([f, [, b]]) => [f, b])));
  // A project's own git settings must not change what the reviewer gets.
  for (const [key, value] of [["diff.suppressBlankEmpty", "true"], ["diff.noprefix", "true"], ["diff.context", "0"], ["diff.algorithm", "patience"], ["core.quotePath", "true"], ["color.ui", "always"]]) git(dir, "config", key, value);
  writeFileSync(path.join(dir, ".git", "info", "attributes"), "*.txt binary\n*.js -diff\n");
  const { prompt: text, codes } = prompt(dir, ...commits);
  assert.match(text, /manifest: 18 files changed/);
  assert.ok(codes.length >= 8, "a single long line holds no codes");
  for (const code of codes) assert.equal(text.split(code).length, 2);
  assert.match(text, /file "bom\.txt" changed[^\n]*starts with a UTF-8 byte order mark/);
  assert.match(text, /file "added\.txt" added[^\n]*no newline at the end/);
  assert.match(text, /file "added-empty\.txt" added[^\n]*0 bytes, empty/);
});

test("a code inside a long line never cuts a character in two (fails if an emoji reaches the reviewer broken, or stops the review)", (t) => {
  const line = "\u{1f600}".repeat(80_000);
  const { dir, commits: [from, even, odd] } = history(t, { "x.txt": "x\n" }, { "a.txt": line }, { "a.txt": `x${line}` });
  for (const to of [even, odd]) assert.equal(prompt(dir, from, to).codes.length, 3);
});

test("mode changes and links are shown (fails if a file that became a script or a link looks unchanged)", (t) => {
  const { dir, commits } = history(t, { "run.sh": "echo\n", "was-file": "text\n", target: "t" }, { files: { target: "t2" }, index: [["100755", "run.sh"]] });
  const blob = git(dir, "rev-parse", "HEAD:target");
  git(dir, "update-index", "--cacheinfo", `120000,${blob},was-file`);
  git(dir, "commit", "-qm", "link");
  const { prompt: text } = prompt(dir, commits[0], git(dir, "rev-parse", "HEAD"));
  assert.match(text, /file "run\.sh" mode only, 100644 to 100755, the whole file: [^\n]*\necho\n/);
  assert.match(text, /file "was-file" before its type changed[^\n]*\ntext\n/);
  assert.match(text, /file "was-file" after its type changed, the whole file \(a symbolic link[^\n]*\nt2\n/);
});

test("the text is checked against git before it is sent (fails if a missing, doubled, altered or extra file goes unnoticed)", (t) => {
  const { dir, commits: [from, to] } = history(t, { "a.txt": "one\ntwo\n", "c.txt": "c\n" }, { "a.txt": "one\n2\n", "b.txt": "b\n", "c.txt": null });
  const sorted = sortEntries(inspect(dir, from, to), NONE);
  const { text, tag } = composeWork(dir, sorted, { from, to });
  const prove = (changed, more = {}) => () => proveComplete(changed, { tag, inserts: [], ...sorted, ...more });
  prove(text)();
  const section = (name) => text.slice(text.indexOf(`\n----- ${tag} file "${name}"`)).split(`\n----- ${tag} `).slice(0, 2).join(`\n----- ${tag} `).split("\n=====")[0];
  assert.throws(prove(text.replace(section("b.txt"), "")), /"b\.txt" is missing/);
  assert.throws(prove(text.replace(section("b.txt"), section("b.txt") + section("b.txt"))), /in it twice/);
  assert.throws(prove(text.replace("+2", "+3")), /differs from what git holds/);
  assert.throws(prove(text.replace("-two", "-too")), /differs from what git holds/, "the old side was not checked");
  assert.throws(prove(text, { entries: sorted.entries.slice(1) }), /did not change/);
  assert.throws(prove(text, { leftOut: [{ ...sorted.entries[0], hidden: ["after"] }] }), /was to be left out/);
  assert.throws(prove(text, { leftOut: [{ file: "z.txt" }] }), /did not change/);
  assert.throws(prove(text, { inserts: ["<<gone>>"] }), /reading code/);
  assert.equal(rebuild("not a hunk\n a"), null);
});

test("work over the limit is refused with the files that take the room, counting everything sent (fails if a long prompt slips past the limit)", (t) => {
  const { dir, commits: [from, to] } = history(t, { "x.txt": "x\n" }, { "big.txt": "word ".repeat(2000), "small.txt": "s\n", "logo.bin": "\u0000" });
  const sorted = sortEntries(inspect(dir, from, to), NONE);
  const readable = { ...sorted, blocked: [], entries: sorted.shown };
  const ask = (work, limit, instructions = "Review it.") => () => workPrompt(dir, work, { from, to, branch: "b", instructions, limit });
  const { length } = ask(readable, 50_000)().prompt;
  assert.throws(ask(readable, length - 100), /largest files: "big\.txt" \(\d+\), "small\.txt"/);
  assert.throws(ask(readable, length + 100, "i".repeat(300)), /more than this reviewer is handed whole/, "the instructions were not counted");
  assert.throws(ask(sorted, 100), (error) => /cannot be shown/.test(error.message) && /largest files/.test(error.message), "only one of two problems was named");
});

test("what a file seems to be, and what the owner should hear first (fails if a program or readable text is offered as a harmless file)", () => {
  const about = (file, text, encoding = "latin1") => identify(file, Buffer.from(text, encoding));
  assert.deepEqual(about("a.pdf", "%PDF-1.7\0"), { type: "PDF document" });
  assert.match(about("a.pdf", "MZ\0\0").warning, /program/);
  assert.match(about("a.zip", "PK\x03\x04\0").warning, /can hold other files/);
  assert.match(about("run", "#!/bin/sh\n\0").warning, /script/);
  assert.match(about("a.mjs", "let a\0").warning, /program or source file/);
  assert.match(about("a.txt", "caf\xe9").warning, /converting it to UTF-8/);
  assert.equal(about("a.txt", "\ufeffhello", "utf16le").type, "UTF-16 text");
  assert.match(about("a.txt", "hello, this has no mark", "utf16le").warning, /converting it to UTF-8/);
  assert.equal(quoted("a\u202eb\n.txt"), '"a\\u202eb\\n.txt"', "a name could hide or forge part of a line");
});

test("the readable version of a file is shown even when its other version was left out (fails if new text hides behind an old file)", (t) => {
  const latin = Buffer.from("caf\xe9 old\n", "latin1");
  const { dir, commits: [from, to] } = history(t, { "to.txt": latin, "gone.txt": "readable before\n" }, { "to.txt": "caf\u00e9 new\n", "gone.txt": "\u0000now binary" });
  const entries = inspect(dir, from, to);
  const approved = new Map(entries.map((entry) => [approvalLine("b", entry), "docs/decisions/2026-01-01-x.md"]));
  const { prompt: text } = prompt(dir, from, to, { approved });
  assert.match(text, /file "to\.txt" after the change \(its old version is not shown\)[^\n]*\ncaf\u00e9 new\n/);
  assert.match(text, /file "gone\.txt" before the change \(its new version is not shown\)[^\n]*\nreadable before\n/);
  assert.match(text, /"to\.txt" \(text that is not UTF-8, 9 bytes, changed; only its old version, the new one can be read\)/);
  assert.doesNotMatch(text, /now binary/);
  const sorted = sortEntries(entries, { branch: "b", approved });
  const { text: work, tag } = composeWork(dir, sorted, { from, to });
  assert.throws(() => proveComplete(work.replace("caf\u00e9 new", "cafe new"), { tag, inserts: [], ...sorted }), /differs from what git holds/);
});

test("an approval covers one version of one file, and never a submodule (fails if the file can change after the owner agreed)", (t) => {
  const { dir, commits: [from, first, second] } = history(t, { "docs/decisions/2026-01-01-x.md": "x\n" }, { "a.bin": "\u0000one" }, { "a.bin": "\u0000two" });
  const [entry] = inspect(dir, from, first);
  const line = approvalLine("b", entry);
  writeFileSync(path.join(dir, "docs/decisions/2026-01-01-x.md"), `The owner said yes.\r\n\r\n${line}\r\n`);
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "approve");
  const approved = approvedLines(dir, git(dir, "rev-parse", "HEAD"), "docs/decisions");
  assert.deepEqual([...approved], [[line, "docs/decisions/2026-01-01-x.md"]]);
  assert.equal(sortEntries(inspect(dir, from, first), { branch: "b", approved }).leftOut.length, 1);
  assert.equal(sortEntries(inspect(dir, from, second), { branch: "b", approved }).blocked.length, 1, "the file changed, and the old approval still counted");
  assert.equal(sortEntries(inspect(dir, first, second), { branch: "b", approved }).blocked.length, 1);
  assert.equal(approvedLines(dir, first, "docs/decisions").size, 0);
  // A project's own git settings, and a later record that takes the approval back.
  git(dir, "config", "grep.column", "true");
  git(dir, "config", "grep.lineNumber", "true");
  assert.equal(approvedLines(dir, git(dir, "rev-parse", "HEAD"), "docs/decisions").size, 1);
  writeFileSync(path.join(dir, "docs/decisions/2026-01-02-y.md"), "See the field **Replaces:** `docs/decisions/2026-01-01-x.md` in the template.\n");
  const count = () => {
    git(dir, "add", "-A");
    git(dir, "commit", "-qm", "more");
    return approvedLines(dir, git(dir, "rev-parse", "HEAD"), "docs/decisions").size;
  };
  assert.equal(count(), 1, "a mention of the field took an approval back");
  for (const field of ["**Replaces:** `docs/decisions/2026-01-01-x.md`", "**Replaces:** `docs\\decisions\\2026-01-01-x.md`", "**Replaces:** the earlier record,\r\n`docs/decisions/2026-01-01-x.md`"]) {
    writeFileSync(path.join(dir, "docs/decisions/2026-01-02-y.md"), `# Y\r\n${field}\r\n`);
    assert.equal(count(), 0, `still approved: ${field}`);
  }
  writeFileSync(path.join(dir, "docs/decisions/2026-01-02-y.md"), "y\n");
  writeFileSync(path.join(dir, "docs/decisions/2026-01-01-x.md"), "x\n");
  writeFileSync(path.join(dir, "docs/decisions/README.md"), `${line}\n`);
  assert.equal(count(), 0, "an example in a README approved it");
  assert.equal(approvedLines(dir, null, "docs/decisions").size, 0);

  git(dir, "update-index", "--add", "--cacheinfo", `160000,${first},vendor`);
  git(dir, "commit", "-qm", "submodule");
  const head = git(dir, "rev-parse", "HEAD");
  const vendor = inspect(dir, `${head}^`, head);
  const all = new Map([[approvalLine("b", vendor[0]), "x"]]);
  assert.equal(sortEntries(vendor, { branch: "b", approved: all }).blocked.length, 1, "a submodule was left out");
  assert.throws(() => prompt(dir, `${head}^`, head, { approved: all }), /submodule cannot be left out/);
});

test("the log shows how much of each patch was printed, by marks of its own (fails if another file, a few lines, or the middle of an output cut short stands in for it)", () => {
  const mark = (text) => markPatch(Buffer.from(text), "0123456789ab");
  const long = mark(`+${"caf\u00e9 ".repeat(20_000)}`);
  assert.ok(long.codes.length > 20, "one long line has one mark");
  assert.equal(long.bytes.toString("utf8").replace(/<<0123456789ab reading code \d+: \w{8}>>/g, ""), `+${"caf\u00e9 ".repeat(20_000)}`, "a mark cut a character in two");
  const patches = [{ file: "a", ...mark("+}\n") }, { file: "b", ...mark("+}\n") }, { file: "c", ...long }];
  const share = (...outputs) => readShare(patches, outputs).map((entry) => entry.share);
  assert.deepEqual(share("+}\n"), [0, 0, 0], "a file with nothing of its own counted as read");
  assert.deepEqual(share(patches[0].bytes.toString("utf8")), [1, 0, 0]);
  const text = patches[2].bytes.toString("utf8");
  assert.equal(share(text.slice(0, 200))[2], 0, "the first line stood in for the file");
  assert.ok(share(text)[2] < 0.5, "the middle of an output that reaches the model cut short counted");
  const pieces = Array.from({ length: Math.ceil(text.length / 12_000) }, (_, i) => text.slice(Math.max(0, i * 12_000 - 100), (i + 1) * 12_000));
  assert.equal(share(...pieces)[2], 1);
  const short = { file: "d", ...mark("diff --git a/d b/d\n@@ -1 +1 @@\n-a\n+b\n") };
  assert.equal(short.codes.length, 1);
  assert.equal(readShare([short], [short.bytes.toString("utf8").split("\n").slice(0, 3).join("\n")])[0].share, 0, "a patch's first lines counted as its change");
  // The end of a patch says nothing about its start.
  const hunks = mark(`${"x".repeat(100)}\n${Array.from({ length: 40 }, (_, i) => `+const v${i} = ${i};${" ".repeat(15)}`).join("\n")}\n`);
  const tail = (n) => readShare([{ file: "e", ...hunks }], [hunks.bytes.toString("utf8").split("\n").slice(-n).join("\n")])[0].share;
  assert.ok(tail(3) < 0.5 && tail(12) < 1, `the last lines of a short patch passed for all of it: ${tail(3)}, ${tail(12)}`);
  const judge = (...files) => {
    const { skipped, cut, little } = judgeReading(files.map(([size, printed, share = printed], i) => ({ file: i, size, printed, share })));
    return [skipped.length, cut, little.length];
  };
  assert.deepEqual(judge([100, 1], [100, 1]), [0, false, 0]);
  assert.deepEqual(judge([100, 0], [9e6, 1]), [1, false, 1], "a small file nobody opened was lost in a big change");
  assert.deepEqual(judge([100, 0.4], [100, 0.5]), [1, false, 2]);
  assert.deepEqual(judge([5e6, 0.1]), [0, false, 1]);
  assert.deepEqual(judge([100, 1, 0], [1000, 1]), [0, false, 1], "one file in the middle of a long output ended the review, or went unsaid");
  assert.deepEqual(judge([1000, 1, 0.5]), [0, true, 1], "a change printed in one go counted as read");
  assert.equal(markPatch(Buffer.from([0x2b, 0xe9, 0x0a]), "0123456789ab").bytes.filter((byte) => byte === 0xe9).length, 1, "a byte that is not UTF-8 was changed");
});

test("a wording edit changes plain words in a page's prose and nothing else (fails if a setting, a placeholder, a link, code, a price or legal wording can change under that name)", () => {
  const say = (before, after) => `${JSON.stringify(before)} to ${JSON.stringify(after)}`;
  const same = (before, after, numbers = false) => assert.deepEqual([compareWording(before, after).why, compareWording(before, after).numbers], [undefined, numbers], say(before, after));
  const more = (before, after, why = /./) => assert.match(compareWording(before, after).why ?? "", why, `${say(before, after)} passed as wording`);
  same("# Welcome in\n\nCome and visit us.\n", "# Welcome in\n\nCome by any time, we're friendly.\n");
  same("Pay {amount} today, %s.\n", "Pay {amount} right now, %s.\n");
  same("{{name}} has arrived.\n", "{{name}} has landed.\n");
  same("- See [our **hours**](/visit) first.\n", "- Look at [our **hours**](/visit) first.\n");
  same("- See [our hours](/visit) first.\n", "- See [our hours](/visit) before you come.\n");
  same("**Hello all** old friends\n", "**Hello all** dear friends\n");
  assert.deepEqual(compareWording("a\nold words\n", "a\nnew words\n").lines, [{ at: 2, was: "old words", now: "new words" }]);
  same("---\ntitle: Welcome\n---\n\nold words\n", "---\ntitle: Welcome\n---\n\nnew words\n");
  same("line\r\nold words\r\n", "line\r\nnew words\r\n");
  same("Hi.\n\nNote: Come by today\n", "Hi.\n\nTip: Come by today\n");
  same("Look at https://a.example/x\n", "Please look at https://a.example/x\n");
  same("<div>\n\nold words\n\n</div>\n", "<div>\n\nnew words\n\n</div>\n");
  same("Caf\u00e9 is open \u2013 come in\n", "The caf\u00e9 is open \u2013 step inside\n");
  same("$20 per month\n", "$30 per month\n", true);
  same("Open 9 to 5 in May, most days.\n", "Open 9 to 5 in May, nearly every day.\n", true);
  // A number may change, with a word about it, and so may what stands beside it.
  for (const [before, after] of [
    ["Pay $25 to start.\n", "Pay $30 to start.\n"],
    ["Pay $10 today, $90 later\n", "Pay $90 today, $10 later\n"],
    ["Pay \u20ac10 now\n", "Pay \u00a310 now\n"],
    ["Pay $25 now\n", "Pay -$25 now\n"],
    ["Pay 10 \u20ac now\n", "Pay 10 \u00a3 now\n"],
    ["Save \u0661\u0660 today\n", "Save \u0665\u0660 today\n"],
    ["Buy now for $19.99\n", "Buy now for $19.99/month\n"],
    ["Just $25 per month\n", "Just $25 per year\n"],
  ]) same(before, after, true);
  for (const [before, after, why] of [
    ["a\n", "a\nb\n"],
    ["same\n", "same\n"],
    // Settings at the top of a page, with marks or without.
    ["---\ndraft: true # review\n---\n", "---\ndraft: false # review\n---\n", /settings at the top/],
    ["+++\nlayout = wide one\n+++\n", "+++\nlayout = small one\n+++\n", /settings at the top/],
    ["Layout: wide one\n\nHi\n", "Layout: small one\n\nHi\n", /settings at the top/],
    // Placeholders.
    ["Pay {amount} now\n", "Pay {total} now\n"],
    ["Pay {amount} now\n", "Pay now\n"],
    ["Hello %(name)s\n", "Hello %(admin)s\n"],
    ["Use your code :token\n", "Use your code :password\n"],
    ["Dear %s, you have %d items\n", "Dear %d, you have %s items\n"],
    ["From {a} to {b}\n", "From {b} to {a}\n"],
    ["Hi {{ name }}\n", "Hi {{ email }}\n"],
    ["Hi $name there\n", "Hi $total there\n"],
    // Links, images and addresses.
    ["See [us](/visit)\n", "See [us](/shop)\n"],
    ["[Basic](/basic) or [Pro](/pro)\n", "[Basic](/pro) or [Pro](/basic)\n"],
    ["Ask [support][help]\n", "Ask [support][pay]\n"],
    ["Ask [support][]\n", "Ask [sales][]\n"],
    ["Ask [support] now\n", "Ask [sales] now\n"],
    ["Go [Pay](/shop)\n", "Go ![Pay](/shop)\n"],
    ["Hi\n[pay]: /shop\n", "Hi\n[pay]: /other\n", /definition/],
    ["See https://a.example/x\n", "See https://b.example/x\n"],
    ["Mail a@x.example today\n", "Mail b@x.example today\n"],
    ["Open example.com today\n", "Open example.org today\n"],
    // HTML, and what stands inside it.
    ["Hello there\n", "Hello <b>there</b>\n"],
    ["Hello there\n", "Hello <script>there\n", /HTML/],
    ["<a\n  title=\"a\"\n  href=\"/catalog\">x</a>\n", "<a\n  title=\"a\"\n  href=\"/checkout\">x</a>\n", /still open/],
    ["<script>\n\ntrack it now\n</script>\n", "<script>\n\nstop it now\n</script>\n", /still open/],
    ["<!--\nold words\n-->\n", "<!--\nnew words\n-->\n", /still open/],
    ["{% if\nold words\n%}\n", "{% if\nnew words\n%}\n", /template code/],
    // Code.
    ["Run `npm test` now\n", "Run `npm start` now\n"],
    ["```\nold words\n```\n", "```\nnew words\n```\n", /code/],
    ["- ```\n  old words\n  ```\n", "- ```\n  new words\n  ```\n", /code/],
    ["> ~~~\n> old words\n> ~~~\n", "> ~~~\n> new words\n> ~~~\n", /code/],
    ["Hi\n\n    npm run build\n", "Hi\n\n    npm run deploy\n", /code/],
    ["Hi\n\n\tnpm run build\n", "Hi\n\n\tnpm run deploy\n", /code/],
    ["Set my_var there\n", "Set your_var there\n"],
    ["Hi there\nold words\n", "``` there\nold words\n", /code/],
    // Markup.
    ["# Title here\n", "## Title here\n"],
    ["Some words\n", "- Some words\n"],
    ["Some words\n", "Some **words**\n"],
    ["Some words\n", "Some words  \n"],
    ["Some words\n", "\n"],
    ["Some words\n---\n", "Some words\n===\n", /heading|underline/],
    ["::: tip here\n", "::: warning here\n", /directive/],
    ["| old | words |\n", "| new | words |\n", /directive/],
    ["Some words\n", "Some \u200bwords\n", /invisible/],
    ["Some words\r\n", "Some words\n"],
    ["\ufeff---\ndraft: true\n---\n", "\ufeff---\ndraft: false\n---\n", /settings at the top/],
    ["---yaml\ndraft: true\n---\n", "---yaml\ndraft: false\n---\n", /settings at the top/],
    ["\ufeffold words\n", "new words\n", /invisible/],
    ["[Buy](\n  checkout\n)\n", "[Buy](\n  preview\n)\n", /inside of a link/],
    ["Hi\n\n[go]:\n  checkout\n", "Hi\n\n[go]:\n  preview\n", /inside of a link/],
    ["[Buy](shop(sale)old)\n", "[Buy](shop(sale)new)\n"],
    ["[Buy](shop (sale) old )\n", "[Buy](shop (sale) new )\n", /inside of a link/],
    ["Offer ~~$99~~ $29\n", "Offer $99 ~~$29~~\n"],
    [">     npm run build\n", ">     npm run deploy\n", /quotation/],
    ["Use `one\nrun build\ntwo` now\n", "Use `one\nrun deploy\ntwo` now\n", /inside of a link, code/],
    ["{% highlight bash %}\nnpm run build\n{% endhighlight %}\n", "{% highlight bash %}\nnpm run deploy\n{% endhighlight %}\n", /template code/],
    ["<%\nreturn false\n%>\n", "<%\nreturn true\n%>\n", /template code/],
    ["Welcome, __name__!\n", "Welcome, __email__!\n"],
    ["Hi\n\n- [ ] Email me often\n", "Hi\n\n- [ ] Email me rarely\n", /tick box/],
    ["Terms of sale\n---\n\nold words\n", "Terms of sale\n---\n\nnew words\n", /legal/],
    ["We never sell your email address.\n", "We also sell your email address.\n", /legal/],
    ["# Pricing\n", "# Rates\n", /heading/],
    ["Pricing\n===\n", "Rates\n===\n", /heading/],
    ["Field | Value\n--- | ---\nMode | Test\n", "Field | Value\n--- | ---\nMode | Live\n", /table/],
    // What somebody can be held to.
    ["I do not agree to it\n", "I agree to it\n", /legal, privacy or consent/],
    ["We share your personal data\n", "We never share your personal data\n", /legal/],
    ["# Our refund rules\n\nCome by any day\n", "# Our refund rules\n\nCome by on Monday\n", /legal/],
  ]) more(before, after, why);
  assert.equal(notCopyFile("content/pages/home.md"), null);
  for (const file of ["src/home.ts", "content/home.mdx", "content/home.json", "content/home.en.yml", "content/robots.txt", "wyatt.settings.json", "tests/home.md", "content/home.test.md", "content/privacy.md", "content/shop-terms.md", "content/compliance.md", "content/tos.md", "content/EULA.md"]) assert.ok(notCopyFile(file), file);
});

test("an approval must stand plainly on the page, and a withdrawal counts even beside broken markup (fails if hidden or quoted text approves, or an example swallows a withdrawal)", () => {
  const shows = (text, options) => shownText(text, options).split("\n").includes("LINE");
  assert.ok(shows("a\nLINE\nb"));
  assert.ok(shows("The mark `<!--` opens a comment.\nLINE"), "a mark in code opened something");
  assert.ok(shows("```\n<!--\n```\nLINE"), "a mark in a code block opened something");
  assert.ok(shows("<!-- ``` -->\nLINE"));
  for (const hidden of ["<!--\nLINE\n-->", "<code>\nLINE\n</code>", "<pre>\nLINE\n</pre>", "<blockquote>\n\nLINE\n</blockquote>", "```\nLINE\n```", "~~~\n```\nLINE\n~~~", "<!--\n```\n-->\n```\nLINE\n```", "<!-- open\nLINE", "<!-- a -->LINE"]) assert.ok(!shows(hidden), hidden);
  assert.ok(shows("<!-- open\nLINE", { unclosed: false }), "a comment nobody closed hid a withdrawal");
  assert.ok(!shows("<!--\nLINE\n-->", { unclosed: false }));
});
