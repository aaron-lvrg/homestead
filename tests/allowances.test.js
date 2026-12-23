import assert from "node:assert/strict";
import { test } from "node:test";
import { taxYear } from "../shared/allowances.js";

test("tax years", () => {
  assert.deepEqual(taxYear("2026-11-15"), { start: "2026-04-06", end: "2027-04-05", label: "2026/27" });
  assert.equal(taxYear("2026-04-05").label, "2025/26");
  assert.equal(taxYear("2026-04-06").label, "2026/27");
});
