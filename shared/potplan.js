import { monthBills } from "./budget.js";
import { daysBetween, isoDate } from "./dates.js";
import { sum } from "./format.js";
import { billFromPot, canSeparate, lineFromPot } from "./frompot.js";
import { inPeriod, monthKey, paydayInPeriod } from "./paydays.js";
import { TOPUP_NOTE, topups } from "./pots.js";
import { jointPlan } from "./split.js";

const pence = (n) => Math.round(n * 100) / 100;

// Everything paid from each pot in month `key`: { pot id: [{ name, owner, amount }] }
function paidFrom(db, key) {
  const out = {};
  const add = (pot, name, owner, amount) => {
    if (!(amount > 0)) return;
    const items = (out[pot] ??= []), same = items.find((i) => i.name === name && i.owner === owner);
    if (same) same.amount = pence(same.amount + amount); else items.push({ name, owner, amount });
  };
  for (const l of db.budget_lines.filter((l) => l.month === key && lineFromPot(db, l))) add(l.pot_id, l.name || "Untitled", l.owner, Number(l.planned));
  for (const { bill, date, payment, of } of monthBills(db, (rows) => rows, key).items)
    if (bill.pot_id && (of || (billFromPot(db, bill, date) && payment?.status !== "missed"))) add(bill.pot_id, bill.name || "Bill", bill.owner, Number(bill.amount));
  return out;
}

// Pots with what goes into them in month `key`:
//  - monthly: saving. The budget's Savings lines for the pot, or its own monthly amount if there are none (own_monthly, for its edit form)
//  - spending: what the lines and bills paid from it need. Joint ones are shared like the joint account
export function planPots(data, key) {
  const db = { bills: [], bill_payments: [], pot_entries: [], settings: [], ...data };
  const setting = (id, fallback) => db.settings.find((s) => s.id === id)?.value ?? fallback;
  const saving = db.budget_lines.filter((l) => l.month === key && l.pot_id && l.grp !== "needs" && l.grp !== "wants");
  const costs = paidFrom(db, key), share = Object.keys(costs).length ? jointPlan(db, setting, key).share : null;
  return db.pots.map((p) => {
    const own = p.own_monthly ?? p.monthly, mine = saving.filter((l) => l.pot_id === p.id);
    const of = (o) => sum(mine.filter((l) => l.owner === o), "planned");
    const items = (costs[p.id] ?? []).map((i) => {
      const a = i.owner === "joint" ? pence(i.amount * share.a) : i.owner === "a" ? i.amount : 0;
      return { name: i.name, owner: i.owner, amount: i.amount, a, b: pence(i.amount - a) };
    });
    return { ...p, monthly: mine.length ? sum(mine, "planned") : own, monthly_from_budget: mine.length > 0,
      ...((mine.length || "own_monthly" in p) && { own_monthly: own }),
      shares: mine.length ? { a: of("a"), b: of("b"), joint: of("joint") } : undefined,
      spending: items.length ? { total: pence(sum(items, "amount")), a: pence(sum(items, "a")), b: pence(sum(items, "b")), items } : undefined };
  });
}

// One person's payday: everywhere to move money to for month `key`, one row for each, with what it's for in `items`.
//  - rows: from their own account. joint: into joint pots, which either of them can move
//  - left: still to move, of their own rows
export function paydayList(data, setting, who, { key = monthKey(), today } = {}) {
  const db = data, planned = db.budget_months.some((m) => m.id === key), plan = jointPlan(db, setting, key), rows = [], joint = [];
  if (planned) for (const g of plan.groups.filter((g) => g[who] > 0))
    rows.push({ id: g.name, kind: "joint", place: g.name, items: g.parts.filter((p) => p[who] > 0).map((p) => ({ name: p.name, amount: p[who] })), amount: g[who], left: g.moved[who] ? 0 : g[who] });
  const mine = topups(db.pot_entries, planPots(db, key), { who, key, today });
  for (const p of mine) {
    const base = { kind: "pot", pot: p, place: p.locked ? "Private pot" : p.name || "Untitled pot" };
    const items = (p.spending?.items ?? []).filter((i) => i[who] > 0).map((i) => ({ name: i.name, amount: i[who] }));
    const saved = pence(p.own - sum(items, "amount"));
    if (saved > 0) items.push({ name: "saving", amount: saved });
    if (p.own > 0) rows.push({ ...base, id: p.id, items, amount: p.own, left: p.ownLeft });
    if (p.either > 0) joint.push({ ...base, id: `${p.id}:joint`, items: [], amount: p.either, left: p.eitherLeft });
  }
  if (planned) for (const l of db.budget_lines.filter((l) => l.month === key && l.owner === who && l.planned > 0
    && (l.grp === "savings" ? !l.pot_id && !l.paid_from?.trim() : l.separate && canSeparate(db, l)))) {
    const done = l.actual != null || !!plan.movedAll[`line:${l.id}`]?.[who];
    rows.push({ id: `line:${l.id}`, kind: "line", place: l.name || (l.grp === "savings" ? "Savings" : "Untitled"), items: [], filled: l.actual != null, amount: Number(l.planned), left: done ? 0 : Number(l.planned) });
  }
  return { who, rows, joint, left: pence(sum(rows, "left")), plan };
}

const SHOWN_FOR = 3; // days

// What Today says once `who` (or both of you, if not given) has nothing left to move. null: money still to move, nothing planned, or old news.
//  - waiting: the other person, if they still have some to move. Their private pots can't be seen from here, so those don't count
export function paydayDone(data, setting, who, { key = monthKey(), today = isoDate() } = {}) {
  const all = ["a", "b"].map((o) => paydayList(data, setting, o, { key, today })), mine = all.filter((l) => !who || l.who === who);
  if (!mine.some((l) => l.rows.length || l.joint.length) || mine.some((l) => l.left > 0) || all[0].joint.some((r) => r.left > 0)) return null;
  const other = all.find((l) => !mine.includes(l) && l.rows.some((r) => r.left > 0 && !r.pot?.locked));
  // when the last of it was moved. Ticks from before they had a date go by payday instead
  const pots = new Set(all.flatMap((l) => [...l.rows, ...l.joint]).filter((r) => r.pot).map((r) => r.pot.id));
  const dates = [...all.flatMap((l) => l.rows.map((r) => l.plan.movedAll[r.id]?.[l.who])),
    ...data.pot_entries.filter((e) => pots.has(e.pot_id) && e.note === TOPUP_NOTE && inPeriod(e.date, key)).map((e) => e.date)].filter((d) => typeof d === "string");
  const payday = (l) => paydayInPeriod(setting("payday", null), l.who, key);
  if (other) dates.push(payday(other));
  else if (!dates.length) dates.push(...all.filter((l) => l.rows.length).map(payday));
  const last = dates.sort().at(-1);
  return last && daysBetween(last, today) <= SHOWN_FOR ? { waiting: other?.who ?? null } : null;
}
