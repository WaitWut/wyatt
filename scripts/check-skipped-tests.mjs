// Reads the TAP output of `node --test` and fails if a test was skipped, so a skip can
// never read as a pass. Only the private-string tests may skip: their list of names is
// never committed (see scan-private-strings.mjs), so they can only run on a computer that
// has it.
//
//   node scripts/check-skipped-tests.mjs <results.tap>
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const ALLOWED = [/^the private-string scan is clean /, /^the committed example list holds none of the real private strings /];

/** Sort a TAP report's tests into ran, skipped for a known reason, and skipped for no good reason. */
export function readSkips(tap) {
  const tests = [...tap.matchAll(/^\s*(?:not )?ok \d+ - (.*?)(?: # (SKIP|TODO)\b ?(.*))?$/gim)].map(([, name, mark, reason]) => ({ name, mark, reason: reason ?? "" }));
  const skipped = tests.filter((test) => test.mark);
  const allowed = skipped.filter((test) => ALLOWED.some((pattern) => pattern.test(test.name)));
  return { total: tests.length, ran: tests.length - skipped.length, allowed, unexpected: skipped.filter((test) => !allowed.includes(test)) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { total, ran, allowed, unexpected } = readSkips(readFileSync(process.argv[2], "utf8"));
  const lines = [`${ran} of ${total} tests ran.`, ...allowed.map((t) => `Did not run, as expected here: ${t.name}`), ...unexpected.map((t) => `SKIPPED: ${t.name} (${t.reason})`)];
  if (!total) lines.push("No tests were found in the report.");
  console.log(lines.join("\n"));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.map((line) => `- ${line}`).join("\n")}\n`);
  process.exit(!total || unexpected.length ? 1 : 0);
}
