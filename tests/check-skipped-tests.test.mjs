import assert from "node:assert/strict";
import { test } from "node:test";
import { readSkips } from "../scripts/check-skipped-tests.mjs";

test("an unexpected skip is caught, and only the private-string tests may skip (fails if a skipped test can read as passed)", () => {
  const report = readSkips(
    [
      "TAP version 13",
      "ok 1 - a build runs contained",
      "ok 2 - the private-string scan is clean (fails if a private name enters the kit) # SKIP no list",
      "ok 3 - cleanup keeps live work # SKIP pwsh not installed",
      "not ok 4 - a broken one",
      "    ok 1 - a nested one # SKIP",
    ].join("\n"),
  );
  assert.equal(report.total, 5);
  assert.equal(report.ran, 2);
  assert.deepEqual(report.allowed.map((t) => t.name), ["the private-string scan is clean (fails if a private name enters the kit)"]);
  assert.deepEqual(report.unexpected.map((t) => t.name), ["cleanup keeps live work", "a nested one"]);
});
