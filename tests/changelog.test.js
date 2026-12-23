import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { inline, parseChangelog, stampRelease } from "../shared/changelog.js";

const MD = "# Changelog\n\n## Unreleased\n\nHello.\n\n**New**\n- One\n- Two\n\n## 1.0.0 - 2026-11-01\n\n- First\n";

test("changelog: versions, groups and items", () => {
  const [next, first] = parseChangelog(MD.replaceAll("\n", "\r\n"));
  assert.deepEqual([next.version, next.intro, next.groups], [null, "Hello.", [{ title: "New", items: ["One", "Two"] }]]);
  assert.deepEqual([first.version, first.date, first.groups], ["1.0.0", "2026-11-01", [{ title: "", items: ["First"] }]]);
});

test("changelog: releasing stamps the version, and needs something to say", () => {
  const out = stampRelease(MD, "1.1.0", "2026-12-22");
  assert.deepEqual(parseChangelog(out).map((r) => r.version), ["1.1.0", "1.0.0"]); // the new empty Unreleased is hidden
  assert.match(out, /## Unreleased\n\n## 1\.1\.0 - 2026-12-22\n\nHello/);
  assert.throws(() => stampRelease(out, "1.2.0", "2026-12-23"), /Nothing under/);
});

test("changelog: formatting", () => {
  assert.deepEqual(inline("a **b** `c` [d](https://x.test) [e](E.md)"),
    [["text", "a "], ["bold", "b"], ["text", " "], ["code", "c"], ["text", " "], ["link", "d", "https://x.test"], ["text", " "], ["text", "e"]]);
});

test("the real changelog reads properly", () => {
  const all = parseChangelog(readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8"));
  assert.ok(all.some((r) => r.version === "1.0.0"));
  for (const r of all) for (const g of r.groups) assert.ok(g.items.length, `${r.version} ${g.title}`);
});
