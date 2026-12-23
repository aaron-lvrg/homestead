// Reads CHANGELOG.md for the What's new page, and for GitHub releases (scripts/release-notes.mjs).
// The shape: "## 1.2.0 - 2026-12-22" (or "## Unreleased"), an opening line or two, then "**Group**" headings over "- " items.
export function parseChangelog(md) {
  const releases = [];
  for (const line of md.replace(/\r/g, "").split("\n")) {
    const head = line.match(/^## (Unreleased|\d+\.\d+\.\d+)(?: - (\d{4}-\d{2}-\d{2}))?\s*$/);
    const r = releases.at(-1);
    if (head) releases.push({ version: head[1] === "Unreleased" ? null : head[1], date: head[2] ?? null, intro: "", groups: [], text: "" });
    else if (r) {
      r.text += `${line}\n`;
      const group = line.match(/^\*\*(.+)\*\*$/), item = line.match(/^- (.+)$/);
      if (group) r.groups.push({ title: group[1], items: [] });
      else if (item) { if (!r.groups.length) r.groups.push({ title: "", items: [] }); r.groups.at(-1).items.push(item[1]); }
      else if (line.trim() && !r.groups.length) r.intro = `${r.intro} ${line.trim()}`.trim();
    }
  }
  return releases.map((r) => ({ ...r, text: r.text.trim() })).filter((r) => r.text); // an empty Unreleased isn't worth showing
}

// Bold, code and links, the only formatting the changelog uses: "a **b**" -> [["text", "a "], ["bold", "b"]]
export const inline = (text) => text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/).filter(Boolean).map((t) => {
  const link = t.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
  if (link) return /^https:\/\//.test(link[2]) ? ["link", link[1], link[2]] : ["text", link[1]]; // files in the repo mean nothing inside the app
  return t.startsWith("**") ? ["bold", t.slice(2, -2)] : t.startsWith("`") ? ["code", t.slice(1, -1)] : ["text", t];
});

// "## Unreleased" becomes this version, with an empty one above it for whatever comes next.
export function stampRelease(md, version, date) {
  if (!/^## Unreleased\s*$/m.test(md) || parseChangelog(md)[0]?.version !== null) throw new Error("Nothing under \"## Unreleased\" in CHANGELOG.md. Write what changed first");
  return md.replace(/^## Unreleased[^\S\n]*$/m, `## Unreleased\n\n## ${version} - ${date}`);
}
