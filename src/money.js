// The app's money figures as plain functions of the data (no React), so the pages and the server's API
// (/api/v1, /api/mcp) work them out the same way. `db` is every table by name; `visible` filters rows to whoever
// is being shown (rows => rows for everyone).
import { dueDatesInMonth, inNetWorthView, inPeriod, isDebt, isFixedWorth, jointSplit, latestBalance, potBalance, sum } from "./calc.js";

export const OUT = ["needs", "wants", "savings"];
export const NO_SHARE = () => 1;
export const everyone = (rows) => rows;
// Same rule as the app's person switch: a person sees their own rows plus joint ones, "joint" only joint ones.
export const visibleFor = (owner) => (["a", "b", "joint"].includes(owner)
  ? (rows) => rows.filter((r) => r.owner === owner || (owner !== "joint" && r.owner === "joint")) : everyone);

export const paymentFor = (db, billId, date) => db.bill_payments.find((p) => p.bill_id === billId && p.due_date === date);
export const paidAmount = (bill, payment) =>
  !payment ? Number(bill.amount) : payment.status === "missed" ? 0 : Number(payment.amount ?? bill.amount);

// Which budget group a bill counts in: its own setting, else subscriptions are Wants and everything else Needs.
export const billGroup = (b) => b.grp || (b.category === "subscription" ? "wants" : "needs");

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

// Planned money for a month split three ways, plus every line and bill as its own item (biggest first).
// Same weighting as monthTotals, so a person's view counts their share of joint things.
export function monthBreakdown(db, visible, key, weight = NO_SHARE) {
  const lines = visible(db.budget_lines.filter((l) => l.month === key));
  const items = [
    ...lines.filter((l) => OUT.includes(l.grp)).map((l) => ({ name: l.name || "Untitled", grp: l.grp, amount: l.planned * weight(l, key) })),
    ...monthBills(db, visible, key, weight).items.map((i) => ({ name: i.bill.name || "Bill", grp: billGroup(i.bill), amount: Number(i.bill.amount) * weight(i.bill, key), bill: true })),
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

export const activeAccounts = (db, visible) => visible(db.accounts).filter((a) => !a.archived);
// Bank-app pots (not held inside an account) count on their own.
export const ownPotsTotal = (db, pots) => sum(pots.filter((p) => !p.held_in).map((p) => potBalance(db.pot_entries, p.id)));
const signedBalance = (db, a) => (isDebt(a.type) ? -1 : 1) * (latestBalance(db.account_balances, a.id)?.balance ?? 0);
export function netWorthNow(db, accounts, pots = [], view = "savings") {
  return ownPotsTotal(db, pots) + sum(accounts.filter((a) => inNetWorthView(a, view)).map((a) => signedBalance(db, a)));
}
// The part of a view's figure that growth doesn't apply to: property and vehicles minus their loans.
export const fixedWorth = (db, accounts, view) => sum(accounts.filter((a) => isFixedWorth(a.type) && inNetWorthView(a, view)).map((a) => signedBalance(db, a)));
// What "everything" is made of: the savings figure, then each kind it adds, debts negative. The values add up to the total.
export function netWorthParts(db, accounts, pots = []) {
  const kinds = [["pension", "Pensions"], ["property", "Property"], ["vehicle", "Vehicles"], ["mortgage", "Mortgages"], ["debt", "Loans"]];
  return [
    { id: "savings", label: "Savings", value: netWorthNow(db, accounts, pots), accounts: [] },
    ...kinds.map(([id, label]) => {
      const rows = accounts.filter((a) => a.type === id && inNetWorthView(a, "everything") && !inNetWorthView(a, "savings")).map((a) => ({ id: a.id, name: a.name, owner: a.owner, value: signedBalance(db, a) }));
      return { id, label, value: sum(rows, "value"), accounts: rows };
    }).filter((p) => p.accounts.length),
  ];
}


// The monthly balance check: every open account, and every pot that isn't inside an account, with its figure now, when it was last
// updated and whether it's been checked this period. An account is checked once a balance is typed in (a bill taking money off a
// loan isn't a check); a pot once it's in `state`, the "balance-check" setting: { period, pots: [ids], dismissed: [who was shown] }.
export function balanceCheck(db, visible, state, key, owner = "all") {
  const st = state?.period === key ? state : {};
  const accounts = activeAccounts(db, visible).map((a) => {
    const rows = db.account_balances.filter((b) => b.account_id === a.id);
    const now = latestBalance(rows, a.id), typed = latestBalance(rows.filter((b) => b.paid == null), a.id);
    return { kind: "account", id: a.id, name: a.name, owner: a.owner, type: a.type, value: now ? Number(now.balance) : null, updated: now?.date ?? null,
      done: !!typed && inPeriod(typed.date, key) };
  });
  const pots = visible(db.pots).filter((p) => !p.locked && !p.held_in).map((p) => ({
    kind: "pot", id: p.id, name: p.name, owner: p.owner, value: Math.round(potBalance(db.pot_entries, p.id) * 100) / 100,
    updated: db.pot_entries.filter((e) => e.pot_id === p.id).map((e) => e.date).sort().at(-1) ?? null, done: !!st.pots?.includes(p.id),
  }));
  const items = [...accounts, ...pots];
  return { items, pending: items.filter((i) => !i.done).length, state: { period: key, pots: st.pots ?? [], dismissed: st.dismissed ?? [] },
    dismissed: !!st.dismissed?.some((o) => o === "all" || o === owner) };
}

// ---- joint money: who pays what into shared places, and how much of a joint row counts for one person ----
export const DEFAULT_PAID_FROM = "Joint account";

// Places you each pay into from your own lines ("Bills -> Joint account", "Food -> Food pot").
export const fundedPlaces = (db, key) => new Set(db.budget_lines
  .filter((l) => l.month === key && OUT.includes(l.grp) && l.owner !== "joint" && l.paid_from?.trim())
  .map((l) => l.paid_from.trim()));

// How much of a row counts in the budget totals:
//  - joint costs at a place you pay into (joint bills from the Joint account) count 0, because your
//    contributions into it are already counted, so nothing is counted twice
//  - viewing one person, other joint rows count at that person's share; in "Everyone" they count in full
export function shareWeight(db, setting, owner) {
  const plans = {}, funded = {};
  return (row, key) => {
    if (row.owner !== "joint") return 1;
    const place = row.paid_from?.trim() || DEFAULT_PAID_FROM; // bills have no paid_from: the joint account
    if ((funded[key] ??= fundedPlaces(db, key)).has(place)) return 0;
    if (owner !== "a" && owner !== "b") return 1;
    const plan = (plans[key] ??= jointPlan(db, setting, key));
    const g = plan.groups.find((x) => x.name === place);
    return g && g.costs > 0 ? g[owner] / g.costs : 0.5;
  };
}

export function jointPlan(db, setting, key) {
  const lines = db.budget_lines.filter((l) => l.month === key);
  const places = {};
  const at = (name) => (places[name] ??= { name, costs: 0, contrib: { a: 0, b: 0 }, items: [] });
  const cost = (place, name, amount) => {
    const p = at(place);
    p.costs += amount;
    const same = p.items.find((i) => i.name === name);
    if (same) same.amount += amount; else p.items.push({ name, amount });
  };
  for (const l of lines.filter((l) => OUT.includes(l.grp))) {
    if (l.owner === "joint") cost(l.paid_from?.trim() || DEFAULT_PAID_FROM, l.name || "Untitled", Number(l.planned));
    else if (l.paid_from?.trim()) at(l.paid_from.trim()).contrib[l.owner] += Number(l.planned);
  }
  for (const { bill } of monthBills(db, (rows) => rows.filter((b) => b.owner === "joint"), key).items) {
    cost(DEFAULT_PAID_FROM, bill.name || "Bill", Number(bill.amount));
  }
  const incomeA = sum(lines.filter((l) => l.grp === "income" && l.owner === "a"), "planned");
  const incomeB = sum(lines.filter((l) => l.grp === "income" && l.owner === "b"), "planned");
  // split is per place: { "Joint account": "income", ... } (older settings: one string for all)
  const splitSetting = setting("joint-split", {});
  const modeFor = (place) => (typeof splitSetting === "string" ? splitSetting : splitSetting[place] || "equal");
  const stored = setting(`joint-${key}`, {});
  const moved = typeof stored.a === "boolean" || typeof stored.b === "boolean" ? { [DEFAULT_PAID_FROM]: stored } : stored;
  const groups = Object.values(places)
    .filter((p) => p.costs > 0 || p.contrib.a + p.contrib.b > 0)
    .sort((x, y) => (x.name === DEFAULT_PAID_FROM ? -1 : y.name === DEFAULT_PAID_FROM ? 1 : x.name.localeCompare(y.name)))
    .map((p) => {
      // If you each say what you put in, those are the transfers. Otherwise split the costs 50/50 or by income.
      const funded = p.contrib.a + p.contrib.b > 0;
      const t = funded ? p.contrib : jointSplit(p.costs, incomeA, incomeB, modeFor(p.name));
      return { ...p, funded, a: t.a, b: t.b, total: t.a + t.b, mode: modeFor(p.name), moved: moved[p.name] || {},
        spare: funded && p.costs > 0 ? t.a + t.b - p.costs : null };
    });
  return {
    costs: sum(groups, "total"), splitSetting, incomeA, incomeB, groups, movedAll: moved,
    allMoved: groups.length > 0 && groups.every((g) => (!g.a || g.moved.a) && (!g.b || g.moved.b)),
  };
}


// ---- pots and the budget ----
// A pot's monthly top-up comes from the budget: what this period's lines put into it (a Savings line picks its pot).
// A pot no line points at keeps its own monthly amount. own_monthly is the pot's own figure, for its edit form.
export function planPots(db, key) {
  const lines = db.budget_lines.filter((l) => l.month === key && l.pot_id);
  return db.pots.map((p) => {
    const mine = lines.filter((l) => l.pot_id === p.id);
    return mine.length ? { ...p, own_monthly: p.monthly, monthly: sum(mine, "planned"), monthly_from_budget: true } : p;
  });
}

// Interest a month from savings rates, at today's balances: accounts that count in net worth (their apr), plus pots
// that sit on their own in a bank app (their rate). A pot inside an account earns through that account's rate.
export function savingsInterest(db, accounts, pots, view = "savings") {
  const fromAccounts = accounts.filter((a) => inNetWorthView(a, view) && !isDebt(a.type) && !isFixedWorth(a.type) && a.apr > 0)
    .map((a) => (latestBalance(db.account_balances, a.id)?.balance ?? 0) * a.apr / 100 / 12);
  const fromPots = pots.filter((p) => !p.held_in && p.rate > 0).map((p) => potBalance(db.pot_entries, p.id) * p.rate / 100 / 12);
  return sum(fromAccounts) + sum(fromPots);
}
