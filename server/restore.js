import { COLS, db } from "./db.js";
import { HIDDEN_SETTINGS, PRIVATE_TABLES } from "./privacy.js";

// Restore an /api/export file. Everything is replaced in one transaction, except:
//  - private lists/pots the backup only has as locked stubs (exports never include their contents): kept as they are now
//  - passwords of private items that still exist under the same id: kept (exports never include them)
//  - server keys, sign-in accounts and phones signed up for notifications: never touched
// Columns the backup doesn't have get their defaults, and columns this version doesn't know are ignored.
// Rows go in after the ones they point to: budget lines after their pots, bills after the debts they pay off.
const RESTORE_ORDER = ["settings", "accounts", "pots", "budget_months", "budget_lines", "spends", "bills", "bill_payments", "account_balances",
  "contributions", "pot_entries", "lists", "list_items", "goals", "meals", "routine_items", "routine_ticks", "todos"];
export async function restore(backup) {
  const tables = [...RESTORE_ORDER, ...Object.keys(COLS).filter((t) => !RESTORE_ORDER.includes(t))].filter((t) => COLS[t]);
  if (!Array.isArray(backup.settings) || !Array.isArray(backup.budget_months))
    throw Object.assign(new Error("That doesn't look like a Homestead backup file"), { code: 400 });
  const keep = { lists: [], pots: [] };
  for (const t of PRIVATE_TABLES) keep[t] = (backup[t] ?? []).filter((r) => r.locked).map((r) => String(r.id));
  const client = await db.connect();
  const counts = {};
  try {
    await client.query("BEGIN");
    const secrets = (await client.query(`SELECT 'lists' AS t, id::text, secret FROM lists WHERE secret IS NOT NULL
      UNION ALL SELECT 'pots', id::text, secret FROM pots WHERE secret IS NOT NULL`)).rows;
    for (const t of [...tables].reverse()) {
      if (t === "settings") await client.query("DELETE FROM settings WHERE NOT (id = ANY($1))", [[...HIDDEN_SETTINGS]]);
      else if (PRIVATE_TABLES.has(t)) await client.query(`DELETE FROM "${t}" WHERE NOT (id::text = ANY($1))`, [keep[t]]);
      else if (t === "list_items") await client.query("DELETE FROM list_items WHERE NOT (list_id::text = ANY($1))", [keep.lists]);
      else if (t === "pot_entries") await client.query("DELETE FROM pot_entries WHERE NOT (pot_id::text = ANY($1))", [keep.pots]);
      else await client.query(`DELETE FROM "${t}"`);
    }
    for (const t of tables) {
      counts[t] = 0;
      for (const row of Array.isArray(backup[t]) ? backup[t] : []) {
        if (row?.locked || (t === "settings" && HIDDEN_SETTINGS.has(row?.id))) continue;
        const data = Object.fromEntries(Object.entries(row ?? {}).filter(([k]) => COLS[t].has(k) && k !== "secret"));
        if (t === "settings") data.value = JSON.stringify(row.value ?? null); // jsonb: arrays would otherwise go in as pg arrays
        const keys = Object.keys(data);
        if (!keys.length) continue;
        const { rowCount } = await client.query(`INSERT INTO "${t}" (${keys.map((k) => `"${k}"`)}) VALUES (${keys.map((_, i) => `$${i + 1}`)})
          ON CONFLICT DO NOTHING`, Object.values(data));
        counts[t] += rowCount;
      }
    }
    for (const x of secrets) await client.query(`UPDATE "${x.t}" SET secret = $2 WHERE id::text = $1 AND secret IS NULL`, [x.id, x.secret]);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally { client.release(); }
  return { ok: true, counts, keptPrivate: keep.lists.length + keep.pots.length };
}
