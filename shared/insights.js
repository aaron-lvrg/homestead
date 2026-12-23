import { lineActual, monthBills, monthBreakdown, monthTotals, paidAmount } from "./budget.js";
import { monthLabel } from "./dates.js";
import { money, sum } from "./format.js";

const SMALL = 5; // changes under this aren't worth a sentence
const rounded = (n) => money(n, Math.abs(n) >= 100 ? 0 : 2);

// What each need and want cost, by name. While a month is under way that's the plan, so half a month's spending
// is never compared with a whole one. Once it's over, it's what was spent where that's filled in.
function costs(db, visible, key, weight, over) {
  const out = new Map();
  const add = (name, amount) => out.set(name, (out.get(name) ?? 0) + amount);
  for (const l of visible(db.budget_lines.filter((x) => x.month === key && (x.grp === "needs" || x.grp === "wants"))))
    add(l.name || "Untitled", Number((over ? lineActual(db, l) : null) ?? l.planned) * weight(l, key));
  for (const { bill, payment } of monthBills(db, visible, key, weight).items)
    add(bill.name || "Bill", (over ? paidAmount(bill, payment) : Number(bill.amount)) * weight(bill, key));
  return out;
}

// Up to four plain sentences about a month next to the one before it. tone: good, check or plain.
export function monthInsights(db, visible, key, { weight = () => 1, over = false } = {}) {
  const has = (id) => visible(db.budget_lines.filter((l) => l.month === id)).length > 0;
  if (!has(key)) return [];
  const prev = db.budget_months.map((m) => m.id).filter((id) => id < key && has(id)).sort().at(-1);
  const { income, groups } = monthBreakdown(db, visible, key, weight);
  const totals = monthTotals(db, visible, key, weight);
  const out = [];

  const spare = income - totals.plannedOut;
  const diff = over && totals.actualOut != null ? totals.actualOut - totals.actualPlanned : 0;
  if (over) {
    if (Math.abs(diff) >= SMALL) out.push({ tone: diff < 0 ? "good" : "check", text: `${rounded(Math.abs(diff))} ${diff < 0 ? "less" : "more"} went out than planned` });
  } else if (income > 0 && Math.abs(spare) >= SMALL) out.push(spare > 0
    ? { tone: "plain", text: `${rounded(spare)} of this month's income isn't planned yet` }
    : { tone: "check", text: `The plan is ${rounded(-spare)} over what's coming in` });

  if (prev) {
    const last = monthLabel(prev).split(" ")[0];
    const now = costs(db, visible, key, weight, over), before = costs(db, visible, prev, weight, over);
    const changes = [...now].filter(([name]) => before.has(name)).map(([name, v]) => ({ name, by: v - before.get(name), v })).sort((a, b) => b.by - a.by);
    const say = ({ name, by, v }) => `${name} ${over ? "came to" : "is planned at"} ${rounded(v)}, ${rounded(Math.abs(by))} ${by > 0 ? "more" : "less"} than in ${last}`;
    if (changes[0]?.by >= SMALL) out.push({ tone: "check", text: say(changes[0]) });
    else if (changes.at(-1)?.by <= -SMALL) out.push({ tone: "good", text: say(changes.at(-1)) });

    const fresh = [...now].filter(([name, v]) => !before.has(name) && v >= SMALL).sort((a, b) => b[1] - a[1]);
    if (fresh.length) out.push({ tone: "plain", text: fresh.length === 1 ? `${fresh[0][0]} wasn't there in ${last}: ${rounded(fresh[0][1])}`
      : `${fresh.length} costs weren't there in ${last}, ${rounded(sum(fresh.map(([, v]) => v)))} in all. The biggest is ${fresh[0][0]}` });
  }

  const rate = (m) => (m.income > 0 ? Math.round((m.groups.savings / m.income) * 100) : null);
  const r = rate({ income, groups }), was = prev ? rate(monthBreakdown(db, visible, prev, weight)) : null;
  if (r != null && (r > 0 || was > 0)) out.push({ tone: was == null || r === was ? "plain" : r > was ? "good" : "check",
    text: `${r}% of income is set aside for savings${was == null ? "" : r === was ? `, the same as ${monthLabel(prev).split(" ")[0]}` : `, ${r > was ? "up" : "down"} from ${was}% in ${monthLabel(prev).split(" ")[0]}`}` });
  return out;
}
