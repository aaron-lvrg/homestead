import { useState } from "react";
import { Button } from "@heroui/react";
import { markLogged, parseBankCsv } from "../../../shared/bankCsv.js";
import { dateLabel } from "../../../shared/dates.js";
import { money, region, sum } from "../../../shared/format.js";
import { inPeriod, periodLabel } from "../../../shared/paydays.js";
import { useData } from "../../data.jsx";

// Bank CSV -> spends. Each transaction in this budget month goes to a pot or is skipped; ones already logged start skipped.
export function ImportCsv({ monthKey: key, groups }) {
  const { db, create } = useData();
  const [rows, setRows] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const lineIds = new Set(groups.flat().map((l) => l.id));
  const title = (g) => g[0].paid_from?.trim() || g[0].name || "Untitled";
  const read = async (file) => {
    setMsg(null); setRows(null);
    if (!file) return;
    try {
      const monthFirst = new Intl.DateTimeFormat(region().locale).formatToParts(new Date(2026, 0, 31))[0].type === "month";
      const all = parseBankCsv(await file.text(), monthFirst);
      const inMonth = all.filter((r) => inPeriod(r.date, key));
      const first = groups.length === 1 ? groups[0][0].id : "";
      setRows(markLogged(inMonth, db.spends.filter((x) => lineIds.has(x.line_id))).map((r) => ({ ...r, to: r.dupe ? "" : first })));
      if (!inMonth.length) setMsg(`Nothing spent between ${periodLabel(key)} in that file (it has ${all.length} spend${all.length === 1 ? "" : "s"} on other dates)`);
    } catch (e) { setMsg(e.message); }
  };
  const save = async () => {
    setBusy(true);
    const added = new Set();
    try { for (const r of picked) { await create("spends", { line_id: r.to, date: r.date, amount: r.amount, note: r.note }); added.add(r); } } catch { /* it has said why */ }
    const left = picked.length - added.size;
    setBusy(false);
    setRows(left ? rows.filter((r) => !added.has(r)) : null);
    setMsg(`Added ${added.size} spend${added.size === 1 ? "" : "s"}${left ? `. The other ${left} didn't save and ${left === 1 ? "is" : "are"} still here to try again` : ""}`);
  };
  const picked = rows?.filter((r) => r.to) ?? [];
  return (
    <details className="rounded-3xl bg-default/60 p-4 sm:p-5 text-sm">
      <summary className="cursor-pointer font-medium">Import spends from a bank CSV</summary>
      <div className="flex flex-col gap-3 mt-3">
        <p className="text-xs text-muted">Download your transactions as CSV from your bank's website or app. Only money going out
          between {periodLabel(key)} is shown. Pick a pot for each, or leave it on Skip.</p>
        <input type="file" accept=".csv,text/csv" aria-label="Bank CSV file" onChange={(e) => read(e.target.files?.[0])}
          className="text-sm file:mr-3 file:rounded-md file:border-0 file:bg-default file:px-3 file:py-2 file:text-sm" />
        {rows?.length > 0 && (<>
          <ul className="flex flex-col max-h-[28rem] overflow-y-auto">
            {rows.map((r, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 border-b border-separator last:border-0">
                <span className="min-w-0 flex-1 truncate">
                  <span className="tabular-nums text-xs text-muted mr-2">{dateLabel(r.date)}</span>{r.note || "Spend"}
                  {r.dupe && <span className="text-xs text-muted"> · {r.dupe}</span>}
                </span>
                <span className="tabular-nums">{money(r.amount)}</span>
                <select aria-label={`Pot for ${r.note || "spend"} ${money(r.amount)}`} value={r.to}
                  onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))}
                  className="h-9 rounded-[var(--field-radius)] border border-border bg-field px-2 text-sm">
                  <option value="">Skip</option>
                  {groups.map((g) => <option key={g[0].id} value={g[0].id}>{title(g)}</option>)}
                </select>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-3">
            <Button isDisabled={!picked.length} isPending={busy} onPress={save}>Add {picked.length} spend{picked.length === 1 ? "" : "s"}</Button>
            <span className="text-xs text-muted">{money(sum(picked, "amount"))}</span>
          </div>
        </>)}
        {msg && <p className="text-sm text-muted" role="status">{msg}</p>}
      </div>
    </details>
  );
}
