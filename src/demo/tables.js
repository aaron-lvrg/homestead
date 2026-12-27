// The app's tables for the in-browser demo, read from the server's own SCHEMA so a new column is there without touching this file.
import { SCHEMA } from "../../server/schema.js";

const sql = SCHEMA.replace(/--.*$/gm, "");
const HIDDEN = new Set(["push_subs", "api_keys"]);

// Splits "a text, b numeric CHECK (b > 0), UNIQUE (a, b)" on the commas that aren't inside brackets
function pieces(body) {
  const out = [""];
  let depth = 0;
  for (const c of body) {
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && !depth) out.push(""); else out[out.length - 1] += c;
  }
  return out.map((p) => p.trim()).filter(Boolean);
}

function column(text) {
  const [, name, type, rest] = text.match(/^(\w+) (\w+)([\s\S]*)$/);
  const [, table, gone] = rest.match(/REFERENCES (\w+) ON DELETE (CASCADE|SET NULL)/) ?? [];
  return { name, type, required: /NOT NULL|PRIMARY KEY/.test(rest), fallback: rest.match(/DEFAULT ('[^']*'|[\w.]+(?:\(\))?)/)?.[1], ref: table && { table, cascade: gone === "CASCADE" } };
}

// { bills: { columns: { amount: { type, required, fallback, ref } }, unique: [["bill_id", "due_date"]] } }
export const TABLES = {};
for (const [, name, body] of sql.matchAll(/CREATE TABLE IF NOT EXISTS (\w+) \(([\s\S]*?)\);/g)) {
  if (HIDDEN.has(name)) continue;
  const parts = pieces(body), unique = parts.filter((p) => p.startsWith("UNIQUE"));
  TABLES[name] = {
    columns: Object.fromEntries(parts.filter((p) => !p.startsWith("UNIQUE")).map(column).map((c) => [c.name, c])),
    unique: unique.map((u) => u.match(/\((.*)\)/)[1].split(",").map((c) => c.trim())),
  };
}
for (const [, table, text] of sql.matchAll(/ALTER TABLE (\w+) ADD COLUMN IF NOT EXISTS ([^;]+);/g)) {
  const c = column(text);
  if (TABLES[table]) TABLES[table].columns[c.name] = c;
}
for (const t of Object.values(TABLES)) delete t.columns.secret; // a password hash, which the server never sends either

// The short routine every new install starts with
export const ROUTINE = [...sql.matchAll(/\('([^']*)', '([^']*)', '(day|week)', (\d+), (?:NULL|'(\w+)'), (\d+)\)/g)]
  .map(([, name, emoji, per, target, auto, sort]) => ({ name, emoji, per, target: Number(target), auto: auto ?? null, sort: Number(sort) }));
