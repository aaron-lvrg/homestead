// The changelog's part in a release. Nothing here publishes anything.
//   node scripts/release-notes.mjs 1.2.0           prints what changed in 1.2.0, or fails if the changelog doesn't say
//   node scripts/release-notes.mjs --stamp         "Unreleased" becomes "<version> - today". `npm version` runs this and says which version
import { readFileSync, writeFileSync } from "node:fs";
import { parseChangelog, stampRelease } from "../shared/changelog.js";

const file = new URL("../CHANGELOG.md", import.meta.url), md = readFileSync(file, "utf8");
const stamp = process.argv[2] === "--stamp", version = stamp ? process.env.npm_package_version : process.argv[2];
const fail = (text) => { console.error(text); process.exit(1); };
if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) fail("Which version? e.g. node scripts/release-notes.mjs 1.2.0");
if (stamp) {
  const d = new Date(), pad = (n) => String(n).padStart(2, "0");
  try { writeFileSync(file, stampRelease(md, version, `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`)); } catch (e) { fail(e.message); }
} else {
  const release = parseChangelog(md).find((r) => r.version === version);
  console.log(release ? release.text : fail(`CHANGELOG.md has no "## ${version}"`));
}
