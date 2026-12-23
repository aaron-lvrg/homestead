import { billProblem } from "./bills.js";
import { addMonths } from "./dates.js";
import { sum } from "./format.js";
import { inPeriod } from "./paydays.js";
import { potBalance } from "./pots.js";

// The ids are stored in accounts.type and used by the API.
export const ACCOUNT_TYPES = [
  { id: "current", label: "Current account" }, { id: "savings", label: "Savings account" },
  { id: "isa", label: "ISA" }, { id: "lisa", label: "Lifetime ISA" }, { id: "investment", label: "Investments" }, { id: "pension", label: "Pension" },
  { id: "property", label: "Property" }, { id: "vehicle", label: "Vehicle" }, { id: "credit", label: "Credit card" },
  { id: "debt", label: "Loan" }, { id: "mortgage", label: "Mortgage" },
];
export const isDebt = (type) => type === "debt" || type === "credit" || type === "mortgage";
// Net worth = savings, ISAs, pensions, investments and property minus debts. Current accounts are
// month-to-month working money, so they're left out unless switched on for that account.
export const countsInNetWorth = (a) => a.in_net_worth ?? a.type !== "current";
// Net worth has two views. "savings" (the usual figure) leaves out pensions, a house, a vehicle and the loans and mortgages
// behind them, so adding one doesn't move it. "everything" is every account that counts.
// An explicit in_net_worth wins over the type: true counts in both views, false in neither.
// Growth in the projection doesn't apply to these: they stay at their last value, or come down with their payments.
export const isFixedWorth = (type) => ["property", "vehicle", "mortgage", "debt"].includes(type);
export const inNetWorthView = (a, view) => (view === "everything" ? countsInNetWorth(a)
  : a.in_net_worth ?? !(a.type === "current" || a.type === "pension" || isFixedWorth(a.type)));
// What's wrong with a row about to be saved, or null.
export function rowProblem(table, data) {
  if (table === "bills") return billProblem(data);
  if (table === "accounts" && "type" in data && !ACCOUNT_TYPES.some((t) => t.id === data.type))
    return `Unknown account type ${JSON.stringify(data.type)}. Use one of: ${ACCOUNT_TYPES.map((t) => t.id).join(", ")}`;
  return null;
}

// Net worth on every date a balance or pot movement was recorded, carrying each last-known value forward.
// Pots count on their own only when they're not held inside an account (bank-app pots); a pot held in
// an account (e.g. an emergency fund in a Cash ISA) is already counted in that account's balance.
export function netWorthSeries(allAccounts, balances, pots = [], potEntries = [], view = "savings") {
  const accounts = allAccounts.filter((a) => inNetWorthView(a, view));
  const sign = Object.fromEntries(accounts.map((a) => [a.id, isDebt(a.type) ? -1 : 1]));
  const ownPots = new Set(pots.filter((p) => !p.held_in).map((p) => p.id));
  const events = [
    ...balances.filter((b) => b.account_id in sign).map((b) => ({ date: b.date, at: b.created_at ?? "", set: b.account_id, v: sign[b.account_id] * Number(b.balance) })),
    ...potEntries.filter((e) => ownPots.has(e.pot_id)).map((e) => ({ date: e.date, at: e.created_at ?? "", add: Number(e.amount) })),
  ].sort((a, b) => (a.date + a.at).localeCompare(b.date + b.at));
  const latest = {};
  let inPots = 0;
  const out = [];
  for (const ev of events) {
    if (ev.set) latest[ev.set] = ev.v; else inPots += ev.add;
    const value = sum(Object.values(latest)) + inPots;
    if (out.at(-1)?.date === ev.date) out.at(-1).value = value;
    else out.push({ date: ev.date, value });
  }
  return out;
}

export function latestBalance(balances, accountId) {
  let best = null;
  for (const b of balances) if (b.account_id === accountId && (!best || (b.date + b.created_at) > (best.date + best.created_at))) best = b;
  return best;
}

// Net worth projection.
//  - "planned": where you'd be if every month since the first record went to plan (starts at the first real value)
//  - "projected": from today's real value, the next `ahead` months at the current plan
// Each month adds planFor(monthKey) (planned savings) + paydown (debt reduction), then optional annual growth %.
// interest: money a month from savings interest rates (see savingsInterest), added on top of growth.
// paydown can be a function of how many months ahead (0 = the next one), so a loan stops counting once it's cleared.
// fixed: the part of today's value that growth doesn't apply to (house and car minus their loans); it only moves by fixedPaydown.
export function projectNetWorth(series, { planFor, paydown = 0, growth = 0, interest = 0, ahead = 12, fixed = 0, fixedPaydown = 0 }) {
  if (series.length === 0) return [];
  const rate = growth / 100 / 12;
  const at = (p, i) => (typeof p === "function" ? p(i) : p);
  const step = (v, key, i = 0) => v * (1 + rate) + planFor(key) + at(paydown, i) + interest;
  let planned = series[0].value;
  let key = series[0].date.slice(0, 7);
  const rows = series.map((p, i) => {
    const target = p.date.slice(0, 7);
    while (i > 0 && key < target) { key = addMonths(key, 1); planned = step(planned, key); }
    return { date: p.date, value: p.value, planned };
  });
  const last = series.at(-1);
  rows.at(-1).projected = last.value; // join the projection to the real line
  let v = last.value - fixed, still = fixed;
  key = last.date.slice(0, 7);
  for (let i = 0; i < ahead; i++) {
    key = addMonths(key, 1);
    v = step(v, key, i);
    still += at(fixedPaydown, i);
    rows.push({ date: `${key}-28`, projected: v + still });
  }
  return rows;
}

// Net worth by calendar month for the combo chart, from projectNetWorth's rows.
// Real months: worth = the last value that month, change = vs the month before (null for the first month).
// Future months: worth and change come from the projection (future: true).
export function monthlyNetWorth(rows, lastReal = 12) {
  const months = new Map();
  for (const r of rows) {
    const m = r.date.slice(0, 7);
    const cur = months.get(m) || { month: m };
    if (r.value != null) cur.worth = r.value;
    else if (r.projected != null && cur.worth == null) { cur.worth = r.projected; cur.future = true; }
    months.set(m, cur);
  }
  const out = [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
  out.forEach((m, i) => { m.change = i ? m.worth - out[i - 1].worth : null; });
  const firstFuture = out.findIndex((m) => m.future);
  const real = firstFuture < 0 ? out : out.slice(0, firstFuture);
  return [...real.slice(-lastReal), ...(firstFuture < 0 ? [] : out.slice(firstFuture))];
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

// Interest a month from savings rates, at today's balances: accounts that count in net worth (their apr), plus pots
// that sit on their own in a bank app (their rate). A pot inside an account earns through that account's rate.
export function savingsInterest(db, accounts, pots, view = "savings") {
  const fromAccounts = accounts.filter((a) => inNetWorthView(a, view) && !isDebt(a.type) && !isFixedWorth(a.type) && a.apr > 0)
    .map((a) => (latestBalance(db.account_balances, a.id)?.balance ?? 0) * a.apr / 100 / 12);
  const fromPots = pots.filter((p) => !p.held_in && p.rate > 0).map((p) => potBalance(db.pot_entries, p.id) * p.rate / 100 / 12);
  return sum(fromAccounts) + sum(fromPots);
}
