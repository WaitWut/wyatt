// Wyatt self-check. Fails when the kit's own rules drift.
//
//     npm test
//
// Each test names the edit that would make it fail. Copy-only blocks are found by
// their markers (<!-- wyatt:copy-only NAME --> ... <!-- /wyatt:copy-only -->), not by
// headings, so renaming a heading does not break the test.
//
// Why: instructions kept in two places drift apart. A dispatch rebuilt from memory
// once brought back two errors that were already fixed, and a rule was updated
// everywhere except the one place that governed.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { globToRegExp } from "../scripts/lib/settings.mjs";
import { EXAMPLE_LIST, LOCAL_LIST, findList, loadPatterns, scan } from "../scripts/scan-private-strings.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

function kitFiles() {
  // Inside a git checkout, list what git would commit: tracked files plus untracked
  // files that are not ignored. Local test folders stay out.
  try {
    const listed = execFileSync("git", ["-c", "core.quotePath=false", "ls-files", "--cached", "--others", "--exclude-standard", "-z"], { cwd: root, encoding: "utf8" })
      .split("\0")
      .filter((f) => f && /\.(md|mjs|ps1|json|txt)$/.test(f) && existsSync(path.join(root, f)));
    return listed.filter((f) => !/kickoff brief/i.test(f) && f !== LOCAL_LIST);
  } catch {
    // Not a git checkout (an unpacked copy of the kit): walk the folder instead.
  }
  const out = [];
  const walk = (dir, prefix) => {
    for (const name of readdirSync(dir)) {
      if ([".git", "node_modules"].includes(name)) continue;
      const full = path.join(dir, name);
      const rel = prefix ? `${prefix}/${name}` : name;
      if (statSync(full).isDirectory()) walk(full, rel);
      else if (/\.(md|mjs|ps1|json|txt)$/.test(name)) out.push(rel);
    }
  };
  walk(root, "");
  // The kickoff brief and other private planning notes are not part of the kit.
  // The local private-string list is ignored by git and never part of the kit either.
  return out.filter((f) => !/kickoff brief/i.test(f) && f !== LOCAL_LIST);
}

const OPEN = /<!-- wyatt:copy-only ([a-z0-9-]+) -->\r?\n([\s\S]*?)<!-- \/wyatt:copy-only -->/g;

function copyOnlyBlocks() {
  const blocks = [];
  for (const file of kitFiles()) {
    for (const [, name, body] of read(file).matchAll(OPEN)) blocks.push({ file, name, body });
  }
  return blocks;
}

/** The lines that make a block recognisable: long, not fences, not placeholders only. */
function fingerprint(body) {
  return body
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 40 && !l.startsWith("```"));
}

const EXPECTED_BLOCKS = [
  "dispatch-command",
  "dispatch-prompt",
  "correction-command",
  "correction-prompt",
  "question-command",
  "question-prompt",
  "verify-command",
  "second-opinion-command",
  "sensitive-red-team-command",
  "follow-up-review-command",
  "follow-on-dispatch-command",
  "carry-over-dispatch-command",
  "second-opinion-prompt",
  "red-team-prompt",
  "sensitive-red-team-prompt",
  "third-opinion-prompt",
  "follow-up-review-prompt",
];

test("every copy-only block exists exactly once, in templates/dispatch.md (fails if one is deleted, renamed or copied into another marked block)", () => {
  const blocks = copyOnlyBlocks();
  for (const name of EXPECTED_BLOCKS) {
    const found = blocks.filter((b) => b.name === name);
    assert.equal(found.length, 1, `block "${name}" appears ${found.length} times`);
    assert.equal(found[0].file, "templates/dispatch.md", `block "${name}" lives in ${found[0].file}`);
  }
});

test("no copy-only block is pasted anywhere else, marked or not (fails if a skill or the rulebook carries a second copy)", () => {
  const blocks = copyOnlyBlocks();
  for (const file of kitFiles()) {
    if (file === "templates/dispatch.md" || file.startsWith("tests/")) continue;
    const text = read(file);
    for (const block of blocks) {
      for (const line of fingerprint(block.body)) {
        assert.ok(!text.includes(line), `${file} repeats a line of block "${block.name}": ${line}`);
      }
    }
  }
});

test("copy-only markers are balanced (fails if a closing marker is lost)", () => {
  const text = read("templates/dispatch.md");
  const opens = (text.match(/<!-- wyatt:copy-only /g) ?? []).length;
  const closes = (text.match(/<!-- \/wyatt:copy-only -->/g) ?? []).length;
  assert.equal(opens, closes);
});

test("the dispatch prompt keeps its stop rules and its one final verdict line (fails if a clause is dropped as boilerplate)", () => {
  const body = copyOnlyBlocks().find((b) => b.name === "dispatch-prompt").body;
  for (const phrase of [
    "Work only inside it",
    "do not create or switch branches",
    "commit, push",
    "no network access",
    "do not choose one",
    "cannot both",
    "WYATT-VERDICT: PASSED",
    "WYATT-VERDICT: FAILED",
    "WYATT-VERDICT: STOPPED",
    "as its very last line",
    '"completed"',
    "even when you\nbelieve the failure is unrelated",
  ]) {
    assert.ok(body.includes(phrase), `dispatch prompt lost: ${phrase}`);
  }
});

test("the merge gate stops on a missing check (fails if condition 3 is weakened back to 'checks pass')", () => {
  const rb = read("rulebook/RULEBOOK.md");
  assert.match(rb, /Every expected check is present and passed/);
  assert.match(rb, /missing, never started or still running is a\s+stop/);
  assert.match(rb, /If any condition fails, the lead stops/);
});

test("the sensitive-area question is per run and is asked again when risk grows (fails if a yes becomes standing)", () => {
  const rb = read("rulebook/RULEBOOK.md");
  assert.match(rb, /covers this run and its chain of briefs only/);
  assert.match(rb, /never a standing\s+permission/);
  assert.match(rb, /riskier than what the owner agreed to/);
  assert.match(rb, /no sensitive areas only if the owner records/);
});

test("only the owner can waive an independent review, and it is recorded (fails if the rule is softened)", () => {
  const rb = read("rulebook/RULEBOOK.md");
  assert.match(rb, /The lead never skips either review\. Only the owner can waive one/);
  assert.match(read("templates/decision.md"), /## Second opinion and red team/);
});

test("big proposals are red-teamed and flagged to the owner (fails if either rule is dropped)", () => {
  const rb = read("rulebook/RULEBOOK.md");
  assert.match(rb, /a \*\*red team\*\*, which tries to break the plan/);
  assert.match(rb, /\*\*Flag it first\.\*\*/);
  assert.match(rb, /\*\*Sensitive work gets red-teamed too\.\*\*/);
  assert.match(read("skills/wyatt-build/SKILL.md"), /(?<!sensitive-)red-team-prompt/);
  assert.match(read("skills/wyatt-build/SKILL.md"), /`sensitive-red-team-prompt`/);
});

test("review rounds end (fails if the two-round limit, the owner's say after it, or the meaning of blocking is dropped)", () => {
  const rb = read("rulebook/RULEBOOK.md");
  assert.match(rb, /### Good enough, stop/);
  assert.match(rb, /\*\*Two rounds at most\.\*\*/);
  assert.match(rb, /Still blocking after two rounds: stop and ask the owner/);
  assert.match(rb, /In a sensitive area nothing merges with a blocking finding/);
  assert.match(read("skills/wyatt-build/SKILL.md"), /Never\s+start a third round without their yes/);
  for (const name of ["sensitive-red-team-prompt", "follow-up-review-prompt"]) {
    const body = copyOnlyBlocks().find((b) => b.name === name).body.replace(/\s+/g, " ");
    for (const phrase of ["loses or corrupts data", "opens a security or privacy hole", "Everything else is NOTE"]) assert.ok(body.includes(phrase), `${name} lost: ${phrase}`);
  }
});

test("the light path is for small first versions only and keeps one review (fails if a limit or the review is dropped)", () => {
  const rb = read("rulebook/RULEBOOK.md");
  const path = rb.slice(rb.indexOf("**A small first version is not a big proposal.**"), rb.indexOf("For everything else that is big:"));
  for (const limit of [/first version of a new app/, /one or two briefs/, /no accounts, no payments/, /own device/, /touches no sensitive area/, /one independent review of the\s+finished work/, /the full rules apply/]) assert.match(path, limit);
});

test("the author of a fix and its reviewer never share a company (fails if the lead may fix work that gets an independent review)", () => {
  assert.match(read("rulebook/RULEBOOK.md"), /The builder makes every other fix to work that gets an independent review/);
  assert.match(read("skills/wyatt-build/SKILL.md"), /Never in work that gets an independent review/);
});

test("the owner signs off on changes people see or use (fails if merge condition 9 is dropped)", () => {
  const rb = read("rulebook/RULEBOOK.md");
  assert.match(rb, /9\. \*\*The owner has signed off on any change people see or use\*\*/);
  assert.match(read("skills/wyatt-build/SKILL.md"), /all nine conditions/);
  assert.match(read("templates/pr-writeup.md"), /Owner sign-off/);
});

test("the owner is not a mandatory merger (fails if a file makes the owner press merge again)", () => {
  for (const file of kitFiles()) {
    assert.doesNotMatch(read(file), /owner (must|always) (open|merge)s? every/i, file);
  }
});

test("no closing keywords are recommended (fails if a template says 'Closes #')", () => {
  for (const file of kitFiles().filter((f) => f.startsWith("templates/"))) {
    const text = read(file).replace(/never "Closes" or "Fixes"/g, "");
    assert.doesNotMatch(text, /\b(Closes|Fixes|Resolves) #\d+/, file);
  }
});

test("no model names outside the settings file (fails if a model id is written into the rulebook, a skill or a template)", () => {
  const modelish = /\b(gpt-\d|o\d-mini|claude-(opus|sonnet|haiku)|gemini-\d)/i;
  for (const file of kitFiles()) {
    if (file.startsWith("tests/") || file.startsWith("checks/")) continue;
    assert.doesNotMatch(read(file), modelish, file);
  }
});

test("no em dashes in the kit's text (fails if one is added)", () => {
  for (const file of kitFiles()) {
    assert.ok(!read(file).includes("\u2014"), `${file} has an em dash`);
  }
});

test("the settings template parses and has every field the scripts read (fails if a field is renamed)", () => {
  const settings = JSON.parse(read("templates/wyatt.settings.json"));
  for (const key of [
    "project", "paths", "commands", "checks", "brief_checker", "agents", "builder", "review", "data_sharing",
    "read_only_paths", "builder_forbidden_paths", "sensitive_areas", "no_sensitive_areas_decision",
    "owner_only_merge_paths", "merge_deploys", "no_deploy_windows", "direct_to_main_paths", "lead_copy_paths",
  ]) {
    assert.ok(key in settings, `settings template lost "${key}"`);
  }
  assert.deepEqual(Object.keys(settings.builder.models).sort(), ["default", "escalation", "mechanical", "reasoning"]);
  assert.equal(settings.wyatt, "2");
  assert.ok(settings.agents[settings.builder.agent], "builder.agent names no entry under agents");
  for (const role of ["second_opinion", "red_team", "sensitive_red_team", "third_opinion"]) {
    assert.ok(settings.agents[settings.review[role].agent], `review.${role}.agent names no entry under agents`);
  }
  assert.ok(Array.isArray(settings.data_sharing.companies), "data_sharing.companies must be a list");
  for (const key of ["codex_command", "windows_sandbox", "sandbox_shell_dir"]) {
    assert.ok(!(key in settings.builder), `builder.${key} belongs in the machine file, not the committed settings`);
  }
  for (const key of ["command", "windows_sandbox", "shell_dir"]) {
    assert.ok(read("templates/SETTINGS-REFERENCE.md").includes(`\`${key}\``), `SETTINGS-REFERENCE.md does not explain the machine file's "${key}"`);
  }
  const reference = read("templates/SETTINGS-REFERENCE.md");
  for (const key of Object.keys(settings)) {
    if (key === "wyatt") continue;
    assert.ok(reference.includes(key), `SETTINGS-REFERENCE.md does not explain "${key}"`);
  }
});

test("every agent command block goes through the launcher (fails if a block calls an agent directly)", () => {
  const dispatch = read("templates/dispatch.md");
  const commands = [...dispatch.matchAll(/^```powershell\n([\s\S]*?)```/gm)].map((m) => m[1]);
  assert.ok(commands.length >= 5, "expected at least five command blocks in templates/dispatch.md");
  for (const block of commands) {
    const [first, ...lines] = block.trim().split("\n");
    assert.equal(first, "Set-Location -LiteralPath '{repo_root}'", "a command block does not start in the main checkout");
    for (const line of lines) {
      const verb = line.match(/^node '\{launcher\}' (run|correct|ask|verify|review) /)?.[1];
      assert.ok(verb, `a command block runs something other than the launcher: ${line}`);
      // Every value that can be a path sits in single quotes, so a space cannot split it.
      for (const flag of ["--worktree", "--brief", "--prompt-file", "--input"]) {
        if (line.includes(`${flag} `)) assert.match(line, new RegExp(`${flag} '\\{[^']*'`), `${flag} is not quoted in: ${line}`);
      }
      const required = { run: ["--worktree", "--start", "--brief", "--tier", "--prompt-file"], correct: ["--run", "--prompt-file"], ask: ["--run", "--prompt-file"], verify: ["--run"], review: ["--role", "--commit", "--prompt-file"] };
      for (const flag of required[verb]) assert.ok(line.includes(`${flag} `), `${verb} is missing ${flag}: ${line}`);
    }
  }
  const command = (name) => copyOnlyBlocks().find((b) => b.name === name).body;
  assert.match(command("follow-up-review-command"), /--role red-team --builder-run \S.* --after-review \S/, "the second round is not tied to the first");
  assert.match(command("sensitive-red-team-command"), /--role red-team --builder-run \S/);
  assert.doesNotMatch(dispatch, /\bcodex(\.cmd)? exec\b|\{launcher\} exec/, "a block calls Codex directly");
});

test("every relative link in the rulebook and skills points at a file that exists (fails if a template is moved)", () => {
  const sources = kitFiles().filter((f) => f.startsWith("rulebook/") || f.startsWith("skills/") || f === "README.md");
  for (const file of sources) {
    for (const [, target] of read(file).matchAll(/\]\((?!https?:|#)([^)#\s]+)/g)) {
      const resolved = path.join(root, path.dirname(file), target);
      assert.ok(existsSync(resolved), `${file} links to missing ${target}`);
    }
  }
});

test("the rulebook names the scripts the skills call, and they exist (fails if a script is renamed)", () => {
  for (const script of ["check-brief.mjs", "cleanup-worktrees.ps1", "invoke-builder.ps1", "invoke-agent.mjs", "check-direct-to-main.mjs", "check-builder-diff.mjs"]) {
    assert.ok(existsSync(path.join(root, "scripts", script)), `scripts/${script} is missing`);
  }
});

test("glob matching used by the scripts behaves (fails if docs/briefs/** stops matching its own files)", () => {
  assert.ok(globToRegExp("docs/briefs/**").test("docs/briefs/001-a.md"));
  assert.ok(globToRegExp("docs/briefs/**").test("docs/briefs"));
  assert.ok(!globToRegExp("docs/briefs/**").test("docs/briefs-old/x.md"));
  assert.ok(globToRegExp("src/*.ts").test("src/a.ts"));
  assert.ok(!globToRegExp("src/*.ts").test("src/x/a.ts"));
});

// The real private-string list lives outside the repository (see scripts/scan-private-strings.mjs).
// Without it these tests are skipped with the reason, never reported as passed.
const privateList = findList(root);
const noList = privateList.path ? false : `${privateList.reason} The private-string scan did not run.`;

test("the private-string scan is clean (fails if a private name, path or detail enters the kit)", { skip: noList }, () => {
  assert.ok(loadPatterns(privateList.path).length > 0, `the list at ${privateList.path} has no entries`);
  const hits = scan(root, privateList.path);
  assert.deepEqual(hits, [], hits.map((h) => `${h.file}:${h.line} "${h.pattern}"`).join("\n"));
});

test("the committed example list holds none of the real private strings (fails if a real entry is pasted into it)", { skip: noList }, () => {
  const example = read(EXAMPLE_LIST).toLowerCase();
  const leaked = loadPatterns(privateList.path).filter((p) => example.includes(p.toLowerCase()));
  assert.equal(leaked.length, 0, `${EXAMPLE_LIST} contains ${leaked.length} real private string(s)`);
});

test("the old in-repo private-string list is gone (fails if checks/private-strings.txt comes back)", () => {
  assert.ok(!existsSync(path.join(root, "checks/private-strings.txt")), "checks/private-strings.txt must not be in the kit");
});

test("a builder or reviewer started by the launcher is told it is not the lead (fails if the CLAUDE.md template loses the WYATT_ROLE line)", () => {
  assert.match(read("templates/CLAUDE.md"), /If the environment variable `WYATT_ROLE` is set[\s\S]*not as the lead/);
  assert.match(read("scripts/invoke-agent.mjs"), /WYATT_ROLE: role/);
});

test("the one-sentence install leads from the README to steps that exist and ask first (fails if the file moves, the command changes or the question is dropped)", () => {
  const readme = read("README.md");
  const steps = "skills/wyatt-start/install.md";
  assert.ok(existsSync(path.join(root, steps)), `${steps} is missing`);
  assert.ok(readme.includes(steps), `README.md does not point at ${steps}`);
  const { name, plugins } = JSON.parse(read(".claude-plugin/marketplace.json"));
  const { repository } = JSON.parse(read(".claude-plugin/plugin.json"));
  assert.ok(readme.includes(`claude plugin install ${plugins[0].name} --marketplace ${repository}`), "README.md lost the install command");
  assert.ok(readme.includes(`\`${plugins[0].name}@${name}\``), "README.md names the wrong plugin id");
  const install = read(steps);
  assert.match(install, /Wait for a clear yes/);
  assert.match(install, /Never ask for a password, a key or a token/);
  assert.match(install, /Microsoft\.PowerShell .*-v 7\.6\.\d+\.0 --installer-type wix/);
});

test("one place says when a correction is allowed (fails if the dispatch template or the build skill states its own version again)", () => {
  const rb = read("rulebook/RULEBOOK.md").replace(/\s+/g, " ");
  assert.match(rb, /A correction without a new brief is allowed only when every item is a named file, a named line and the exact change, at most five items, with no new behaviour\. Inside a sensitive area it is allowed only before the first independent review, which reads the fix with everything else, and after that for blocking findings from an independent review/);
  const dispatch = read("templates/dispatch.md");
  const section = dispatch.slice(dispatch.indexOf("## 2. Correcting"), dispatch.indexOf("## 3. Asking"));
  const skill = read("skills/wyatt-build/SKILL.md");
  const correct = skill.slice(skill.indexOf("## 4. Correct"), skill.indexOf("## 5. Land"));
  for (const [name, text] of [["templates/dispatch.md section 2", section], ["wyatt-build section 4", correct]]) {
    assert.match(text, /rulebook section 8/i, `${name} does not point at the rulebook`);
    assert.doesNotMatch(text, /at\s+most\s+five|nothing\s+in\s+a\s+sensitive|only\s+for\s+blocking/i, `${name} states the rule again`);
  }
});

test("setup replaces an older workflow only with the owner's yes (fails if the list, the diff, the history rule or the owner's own part is dropped)", () => {
  const skill = read("skills/wyatt-start/SKILL.md");
  const section = skill.slice(skill.indexOf("### Replacing an older workflow"), skill.indexOf("### Landing the setup")).replace(/\s+/g, " ");
  for (const phrase of ["Show the owner one list", "Remove only what was on the list", "Show the actual diff", "Unsure which one it is: it stays", "Read these, never change them", "Keep history", "Do not change, merge or close them", "what only they can change"]) {
    assert.ok(section.includes(phrase), `"Replacing an older workflow" lost: ${phrase}`);
  }
  assert.match(skill, /The one exception is an older workflow the owner agreed to replace/);
});

test("off Windows, setup only reads (fails if installing, writing or starting an agent is allowed there)", () => {
  assert.match(read("skills/wyatt-start/SKILL.md").replace(/\s+/g, " "), /do not install anything, write or change a file, open a pull request or start an agent/);
  const install = read("skills/wyatt-start/install.md").replace(/\s+/g, " ");
  assert.match(install, /do not install anything, write settings or start an agent/);
  assert.match(install, /"On a computer that is not Windows", then stop/);
});

test("a branch Wyatt didn't build is finished only when its author is known (fails if the author rule, the whole-branch read or the pointer from setup is dropped)", () => {
  const skill = read("skills/wyatt-build/SKILL.md");
  const section = skill.slice(skill.indexOf("## Finishing a branch Wyatt didn't build"), skill.indexOf("## When a rule has to bend")).replace(/\s+/g, " ");
  for (const phrase of ["ask which companies' models wrote the branch", "If nobody knows, stop and ask the owner", "however small its part", "follow-on-dispatch-command", "Read the whole branch since main", "no changes is a valid result", "lists the commits that came before Wyatt", "from the bottom", "never with force"]) {
    assert.ok(section.includes(phrase), `"Finishing a branch Wyatt didn't build" lost: ${phrase}`);
  }
  assert.match(read("skills/wyatt-start/SKILL.md"), /"Finishing a branch Wyatt didn't build" in the build skill/);
});

test("two reviews are a way out for mixed work, not a permission (fails if the owner's say, or the lead's limit, is dropped)", () => {
  const rb = read("rulebook/RULEBOOK.md").replace(/\s+/g, " ");
  for (const phrase of ["The two count only together", "the owner first says yes to exactly those commits", "Nobody's yes covers work from a run that broke its isolation", "The lead never sets aside a finding a reviewer called blocking in the files the launcher names", "the merge always needs the owner's own yes", "not a permission. The lead still changes nothing", "no branch that needed two reviews"]) assert.ok(rb.includes(phrase), `the rulebook lost: ${phrase}`);
  const dispatch = read("templates/dispatch.md").replace(/\s+/g, " ");
  for (const phrase of ["Never add one the owner did not agree to", "both start over", "--dry-run"]) assert.ok(dispatch.includes(phrase), `the dispatch template lost: ${phrase}`);
  assert.match(read("skills/wyatt-build/SKILL.md"), /\*\*A branch that got two reviews\.\*\* The same: ask the owner before merging, every time/);
  assert.match(read("templates/pr-writeup.md"), /two reviews, by/);
});

test("the lead changes nothing itself without a quick yes from the owner (fails if the question, or a limit on wording edits, is dropped)", () => {
  const rb = read("rulebook/RULEBOOK.md").replace(/\s+/g, " ");
  for (const phrase of ["The owner says yes first, every time", "If the owner is not there to ask, the change goes to the builder", "One yes covers that change and nothing else", "the owner approved the exact words, old and new shown side by side", "It never covers legal, privacy, payment or consent wording, wherever it stands, a test, or a path that is read-only or only the owner may merge", "`Owner-approved-wording: <date>`"]) assert.ok(rb.includes(phrase), `the rulebook lost: ${phrase}`);
  const skill = read("skills/wyatt-build/SKILL.md").replace(/\s+/g, " ");
  assert.match(skill, /Small, exact, in scope: ask the owner first/);
  assert.match(skill, /Never add that line without the yes/);
  assert.deepEqual(JSON.parse(read("templates/wyatt.settings.json")).lead_copy_paths, [], "a project gets copy paths its owner never approved");
});
