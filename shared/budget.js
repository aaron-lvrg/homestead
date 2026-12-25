import { dueDatesInMonth } from "./bills.js";
import { sum } from "./format.js";

export const OUT = ["needs", "wants", "savings"];
const NO_SHARE = () => 1;
const everyone = (rows) => rows;
// Same rule as the app's person switch: a person sees their own rows plus joint ones, "joint" only joint ones.
export const visibleFor = (owner) => (["a", "b", "joint"].includes(owner)
  ? (rows) => rows.filter((r) => r.owner === owner || (owner !== "joint" && r.owner === "joint")) : everyone);

export const paymentFor = (db, billId, date) => db.bill_payments.find((p) => p.bill_id === billId && p.due_date === date);
export const paidAmount = (bill, payment) =>
  !payment ? Number(bill.amount) : payment.status === "missed" ? 0 : Number(payment.amount ?? bill.amount);

// Which budget group a bill counts in: its own setting, else subscriptions are Wants and everything else Needs.
export const billGroup = (b) => b.grp || (b.category === "subscription" ? "wants" : "needs");

// Whatever is actually due in the month, so a yearly bill only lands in its own. Bills are fixed costs: planned and actual are the
// same, unless the weekly check-in says one cost something else or didn't come out.
export function monthBills(db, visible, key, weight = NO_SHARE) {
  const items = visible(db.bills).filter((b) => b.active)
    .flatMap((b) => dueDatesInMonth(b, key).map((date) => ({ bill: b, date, payment: paymentFor(db, b.id, date) })))
    .sort((a, b) => a.date.localeCompare(b.date));
  return {
    items,
    total: sum(items.map((i) => Number(i.bill.amount) * weight(i.bill, key))), // planned
    actual: sum(items.map((i) => paidAmount(i.bill, i.payment) * weight(i.bill, key))), // confirmed amounts, else as planned
    confirmed: items.filter((i) => i.payment).length,
  };
}

// Weekly-tracked lines get their actual from the weekly check-in entries; others are typed at month end.
// Weekly lines that go into the same pot (e.g. Sam's and Alex's Food, both into "Food pot") share one
// weekly check-in card. Their spends are pooled and split back across the lines by what each planned.
export const potGroup = (db, l) => (l.weekly && l.paid_from?.trim()
  ? db.budget_lines.filter((x) => x.month === l.month && x.weekly && x.paid_from?.trim() === l.paid_from.trim())
  : [l]);
export function lineSpent(db, l) {
  const group = potGroup(db, l);
  const ids = new Set(group.map((x) => x.id));
  const total = sum(db.spends.filter((x) => ids.has(x.line_id)), "amount");
  if (group.length === 1) return total;
  const planned = sum(group, "planned");
  return total * (planned > 0 ? Number(l.planned) / planned : 1 / group.length);
}
export function lineActual(db, l) {
  if (!l.weekly) return l.actual;
  const ids = new Set(potGroup(db, l).map((x) => x.id));
  return db.spends.some((x) => ids.has(x.line_id)) ? lineSpent(db, l) : null;
}

// Bills included. For one person, a joint line counts at that person's share (£250 of a £500 Food pot). For everyone, in full.
export function monthTotals(db, visible, key, weight = NO_SHARE) {
  const lines = visible(db.budget_lines.filter((l) => l.month === key))
    .map((l) => { const w = weight(l, key); const a = lineActual(db, l); return { ...l, planned: l.planned * w, actual: a == null ? null : a * w }; });
  const out = lines.filter((l) => OUT.includes(l.grp));
  const act = out.filter((l) => l.actual != null);
  const bills = monthBills(db, visible, key, weight);
  return {
    income: sum(lines.filter((l) => l.grp === "income"), "planned"),
    plannedOut: sum(out, "planned") + bills.total,
    actualOut: act.length ? sum(act, "actual") + bills.actual : null,
    actualPlanned: sum(act, "planned") + bills.total,
  };
}

// A month's spending (needs, wants and bills) apart from its savings, for charts. actual is null until something is filled in.
// Savings count as planned until you fill in what you really saved.
export function spentAndSaved(db, visible, key, weight = NO_SHARE) {
  const lines = visible(db.budget_lines.filter((l) => l.month === key)).map((l) => ({ grp: l.grp, planned: l.planned * weight(l, key), actual: lineActual(db, l), w: weight(l, key) }));
  const spending = lines.filter((l) => l.grp === "needs" || l.grp === "wants"), filled = spending.filter((l) => l.actual != null);
  const bills = monthBills(db, visible, key, weight);
  const savings = lines.filter((l) => l.grp === "savings");
  return {
    planned: sum(spending, "planned") + bills.total,
    toSave: sum(savings, "planned"),
    actual: filled.length ? sum(filled.map((l) => l.actual * l.w)) + bills.actual : null,
    saved: sum(savings.map((l) => (l.actual == null ? l.planned : l.actual * l.w))),
  };
}

// Planned money for a month split three ways, plus every line and bill as its own item (biggest first).
// Same weighting as monthTotals, so a person's view counts their share of joint things.
export function monthBreakdown(db, visible, key, weight = NO_SHARE) {
  const lines = visible(db.budget_lines.filter((l) => l.month === key));
  const items = [
    ...lines.filter((l) => OUT.includes(l.grp)).map((l) => ({ id: l.id, name: l.name || "Untitled", grp: l.grp, amount: l.planned * weight(l, key) })),
    ...monthBills(db, visible, key, weight).items.map((i) => ({ id: `${i.bill.id}:${i.date}`, name: i.bill.name || "Bill", grp: billGroup(i.bill), amount: Number(i.bill.amount) * weight(i.bill, key), bill: true })),
  ].filter((i) => i.amount > 0).sort((a, b) => b.amount - a.amount);
  const groups = Object.fromEntries(OUT.map((g) => [g, sum(items.filter((i) => i.grp === g), "amount")]));
  return { income: sum(lines.filter((l) => l.grp === "income").map((l) => l.planned * weight(l, key))), groups, items };
}

// Weekly-tracked money for a month, one entry per pot/line: { name, lines, planned, spent, left }.
// Lines going into the same pot are pooled, same as the weekly check-in cards.
export function weeklyPots(db, key, filter = (rows) => rows, names = {}) {
  const weekly = db.budget_lines.filter((l) => l.month === key && l.weekly && l.grp !== "income");
  const shown = new Set(filter(weekly).map((l) => l.id));
  const groups = Object.values(weekly.reduce((acc, l) => { (acc[l.paid_from?.trim() || l.id] ??= []).push(l); return acc; }, {}))
    .filter((g) => g.some((l) => shown.has(l.id)));
  const pots = groups.map((lines) => {
    const planned = sum(lines, "planned");
    const spent = sum(lines.map((l) => lineSpent(db, l)));
    return { name: lines[0].paid_from?.trim() || lines[0].name || "Untitled", lines, planned, spent, left: planned - spent };
  });
  // two lines with the same name (Sam's Fuel, Alex's Fuel): say whose
  for (const p of pots) {
    if (pots.filter((x) => x.name === p.name).length > 1 && p.lines.length === 1) p.name += ` (${names[p.lines[0].owner] ?? "Joint"})`;
  }
  return pots;
}

// A pot's monthly top-up comes from the budget: what this period's lines put into it (a Savings line picks its pot).
// A pot no line points at keeps its own monthly amount. own_monthly is the pot's own figure, for its edit form.
export function planPots(db, key) {
  const lines = db.budget_lines.filter((l) => l.month === key && l.pot_id);
  return db.pots.map((p) => {
    const mine = lines.filter((l) => l.pot_id === p.id);
    const of = (o) => sum(mine.filter((l) => l.owner === o), "planned");
    return mine.length ? { ...p, own_monthly: p.monthly, monthly: sum(mine, "planned"), monthly_from_budget: true, shares: { a: of("a"), b: of("b"), joint: of("joint") } } : p;
  });
}
