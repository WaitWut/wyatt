// The brief checker's early warning about an independent review (scripts/check-brief.mjs).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { checkBrief } from "../scripts/check-brief.mjs";
import { tempDir } from "./helpers/temp-repo.mjs";

const settings = { sensitive_areas: [{ name: "Payments", paths: ["src/pay/**"] }] };
const brief = (review, files) => `# 1\n\n### Model tier\n\n\`default\`\n\n### Effort\n\n\`medium\`\n\n${review}\n## Files\n\n${files}\n- **Must not change:** \`src/pay/locked.png\`\n`;
const says = (area, files) => `## Independent review\n\n- **Sensitive area:** ${area}\n- **Files a reviewer can't read as text:** ${files}\n`;
const PAY = "- **May change:** `src/pay/a.mjs`";

test("a sensitive brief says which files its reviewer can't read (fails if the owner first hears of it after the build)", async (t) => {
  const root = tempDir("wyatt-brief-");
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, "001.md");
  const check = async (text, using = settings) => {
    writeFileSync(file, text);
    return checkBrief(file, { root, settings: using });
  };
  const fails = async (text, pattern) => assert.match((await check(text)).failures.join("\n"), pattern);
  const passes = async (text) => assert.deepEqual((await check(text)).failures, []);

  await fails(brief("", PAY), /changes the sensitive area Payments, but has no/);
  await fails(brief(says("none", "none"), PAY), /says none, but the files belong to Payments/);
  await fails(brief(says("none / its name in the settings.", "none / each path."), PAY), /"Sensitive area".*not filled in/);
  await fails(brief(says("Payments", "none / each path."), PAY), /must be filled in/);
  await fails(brief(says("Payments", ""), PAY), /must be filled in/);
  await fails(brief(says("Payments", "none"), `${PAY}\n- **May add:** \`docs/plan.pdf\``), /docs\/plan\.pdf cannot be shown/);
  await passes(brief(says("Payments", "none."), PAY));
  await passes(brief(says("none", "none"), "- **May change:** `src/other/a.mjs`").replace("- **Must not", " - **Must not"));
  await passes(brief(says("none", "none"), "- **May change:** `src/other/logo.png`"));
  await passes(brief(says("none", "none"), "- **May change:** `src/other/a.mjs`\n").replaceAll("\n", "\r\n"));
  await fails(brief(says("Payments", "none / each path."), PAY).replaceAll("\n", "\r\n"), /must be filled in/);
  const listed = await check(brief(says("Payments", "`docs/plan.pdf`, added"), `${PAY}\n- **May add:** \`docs/plan.pdf\``));
  assert.deepEqual(listed.failures, []);
  assert.match(listed.warnings.join("\n"), /owner's yes to leave out/);
  assert.deepEqual((await check(brief("", PAY), {})).failures, [], "a project without sensitive areas was asked about them");

  const template = readFileSync(new URL("../templates/brief.md", import.meta.url), "utf8");
  await fails(template, /"Sensitive area".*not filled in/);
});
