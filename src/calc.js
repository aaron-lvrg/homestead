// Pure money/date maths. No React here, so calc.test.js can check it with plain node.

// ---- region: currency, date format, and whether UK-only rules (bank holidays, tax year, ISAs) apply ----
// ponytail: module level like RULES below; DataProvider and the server set it from the "region" setting
export const DEFAULT_REGION = { currency: "GBP", locale: "en-GB", uk: true };
let REGION = DEFAULT_REGION;
const fmt = {};
export function setRegion(r) {
  const next = { ...DEFAULT_REGION, ...(r || {}) };
  try { new Intl.NumberFormat(next.locale, { style: "currency", currency: next.currency }); } catch { return; } // ignore a bad code
  if (next.currency === REGION.currency && next.locale === REGION.locale && next.uk === REGION.uk) return;
  REGION = next;
  for (const k in fmt) delete fmt[k];
}
export const region = () => REGION;
// Hide amounts: while on, every amount prints as dots. Only ever turned on in the browser (applyLook in ui.jsx)
let hidden = false;
export const hideMoney = (on) => { hidden = on; };
export const money = (n, dp = 2) => hidden ? `${currencySymbol()}••••` : (fmt[dp] ??= new Intl.NumberFormat(REGION.locale,
  { style: "currency", currency: REGION.currency, minimumFractionDigits: dp, maximumFractionDigits: dp })).format(n || 0);
export const money0 = (n) => money(n, 0);
// "£", "$", "€", "kr"...: for input prefixes and "Amount (£)" labels
export const currencySymbol = () => new Intl.NumberFormat(REGION.locale, { style: "currency", currency: REGION.currency })
  .formatToParts(0).find((p) => p.type === "currency")?.value ?? REGION.currency;
export const sum = (xs, key) => xs.reduce((t, x) => t + (Number(key ? x[key] : x) || 0), 0);

// ---- dates (all as 'YYYY-MM-DD' / 'YYYY-MM' strings to dodge timezone bugs) ----
const pad = (n) => String(n).padStart(2, "0");
export const isoDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// ---- budget months: calendar months, or payday to payday ----
// Paydays are per person: { a: rule, b: rule }, rule = { type: "day", day, weekend } | { type: "last-working" } | { type: "last-friday" }.
// The budget month starts on whichever payday comes first. No rules = calendar months.
// ponytail: held at module level (DataProvider and the server set it from settings) instead of threading it through every call
let RULES = [];
export function setPayday(p) {
  const list = p?.type || p?.day ? [p.type ? p : { type: "day", ...p }] : [p?.a, p?.b];
  RULES = list.filter((r) => r && r.type && r.type !== "none" && !(r.type === "day" && Number(r.day) === 1 && !r.weekend));
}
const lastDayOfMonth = (key) => { const [y, m] = key.split("-").map(Number); return isoDate(new Date(y, m, 0)); };
const shiftDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return isoDate(d); };
const weekday = (iso) => new Date(iso + "T12:00:00").getDay();

// England & Wales bank holidays that can land at a month end: last Monday of May and of August, plus Christmas.
function isBankHoliday(iso) {
  if (!REGION.uk) return false; // ponytail: only England & Wales known; elsewhere "last working day" just skips weekends
  const md = iso.slice(5);
  if (md === "12-25" || md === "12-26") return true;
  if ((md.startsWith("05-") || md.startsWith("08-")) && weekday(iso) === 1 && shiftDays(iso, 7).slice(5, 7) !== md.slice(0, 2)) return true;
  // Boxing Day / Christmas falling on a weekend move to the following Monday/Tuesday
  if (md === "12-27" || md === "12-28") { const xmas = `${iso.slice(0, 4)}-12-25`; return weekday(xmas) === 6 || weekday(xmas) === 0 || weekday(`${iso.slice(0, 4)}-12-26`) === 6; }
  return false;
}
const isWorkingDay = (iso) => weekday(iso) !== 0 && weekday(iso) !== 6 && !isBankHoliday(iso);

function ruleDate(rule, ym) {
  if (rule.type === "last-working") { let d = lastDayOfMonth(ym); while (!isWorkingDay(d)) d = shiftDays(d, -1); return d; }
  if (rule.type === "last-friday") { let d = lastDayOfMonth(ym); while (weekday(d) !== 5) d = shiftDays(d, -1); return d; }
  const [y, m] = ym.split("-").map(Number);
  let d = isoDate(new Date(y, m - 1, Math.min(28, Math.max(1, Math.round(Number(rule.day)) || 1)), 12));
  if (rule.weekend) while (weekday(d) === 0 || weekday(d) === 6) d = shiftDays(d, -1);
  return d;
}
// The first payday that lands in calendar month `ym` (can be the end of the previous month if moved back for a weekend).
const paydayIn = (ym) => RULES.map((r) => ruleDate(r, ym)).sort()[0];

// Budget month `key` runs from a payday to the day before the next one. A payday on the 15th or later
// funds the *next* month, e.g. paid 25 Oct -> that money is "November" (25 Oct - 24 Nov).
export function periodRange(key) {
  if (!RULES.length) return { start: `${key}-01`, end: lastDayOfMonth(key) };
  const first = Number(paydayIn(key).slice(8)) >= 15 ? addMonths(key, -1) : key;
  return { start: paydayIn(first), end: shiftDays(paydayIn(addMonths(first, 1)), -1) };
}
export const inPeriod = (iso, key) => { const r = periodRange(key); return iso >= r.start && iso <= r.end; };
export function periodKeyFor(iso) {
  const k = iso.slice(0, 7);
  return [k, addMonths(k, 1), addMonths(k, -1)].find((c) => inPeriod(iso, c)) ?? k;
}
export const isCalendarMonths = () => RULES.length === 0;
export const paydayFor = (rule, ym) => ruleDate(rule, ym);
export const periodLabel = (key) => {
  const { start, end } = periodRange(key);
  const f = (iso) => new Date(iso + "T12:00:00").toLocaleDateString(REGION.locale, { day: "numeric", month: "short" });
  return `${f(start)} – ${f(end)}`;
};
export const monthKey = (d = new Date()) => periodKeyFor(isoDate(d));
export function addMonths(key, n) {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
export const monthLabel = (key, short = false) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(REGION.locale, { month: short ? "short" : "long", year: "numeric" });
};
export const dateLabel = (iso) =>
  iso ? new Date(iso + "T12:00:00").toLocaleDateString(REGION.locale, { day: "numeric", month: "short", year: "numeric" }) : "";
// no year, for lists that only cover a few months
export const shortDay = (iso) => new Date(iso + "T12:00:00").toLocaleDateString(REGION.locale, { day: "numeric", month: "short" });
export const daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 864e5);

// ---- goals / pots ----
// Months of saving `monthly` until `balance` reaches `target`. 0 = already there, Infinity = never.
// Months until `balance` reaches `target`, adding `monthly` and earning `rate` % a year (compounded monthly).
export function monthsTo(balance, target, monthly, rate = 0) {
  if (balance >= target) return 0;
  const r = (Number(rate) || 0) / 100 / 12;
  if (!r) return monthly > 0 ? Math.ceil((target - balance) / monthly) : Infinity;
  let b = balance, n = 0;
  while (b < target - 0.005) { b = b * (1 + r) + (monthly || 0); if (++n > 1200) return Infinity; } // 100 years: never
  return n;
}

export function eta(months, fromKey = monthKey()) {
  if (months === 0) return "Ready now";
  if (months === Infinity) return "No monthly amount set";
  return `${monthLabel(addMonths(fromKey, months), true)} (${months} month${months > 1 ? "s" : ""})`;
}

export const potBalance = (entries, potId) => sum(entries.filter((e) => e.pot_id === potId), "amount");

// Running balance after each dated entry: [{date, value}]
export function runningSeries(entries) {
  const byDate = {};
  for (const e of entries) byDate[e.date] = (byDate[e.date] || 0) + Number(e.amount);
  let total = 0;
  return Object.keys(byDate).sort().map((date) => ({ date, value: (total += byDate[date]) }));
}

// For a goal with a date: is the linked pot on course? Returns {state, needMonthly}.
export function goalStatus({ target, target_date, done }, balance, monthly, today = isoDate(), rate = 0) {
  if (done) return { state: "done" };
  if (!(target > 0)) return { state: "no-target" };
  if (balance >= target) return { state: "ready" };
  if (!target_date) return { state: "no-date" };
  const monthsLeft = Math.max(1, Math.round(daysBetween(today, target_date) / 30.44));
  // with interest, the balance grows on its own and each payment earns for the months after it
  const r = (Number(rate) || 0) / 100 / 12, g = (1 + r) ** monthsLeft;
  const needMonthly = Math.max(0, r ? (target - balance * g) * r / (g - 1) : (target - balance) / monthsLeft);
  return { state: monthly >= needMonthly - 0.005 ? "on-track" : "behind", needMonthly, monthsLeft };
}

// ---- bills ----
// How often a bill can repeat, in the order the form lists them. The ids are stored in bills.frequency and used by the API.
const EVERY = {
  weekly: { label: "Weekly", perYear: 52 },
  monthly: { label: "Monthly", months: 1, perYear: 12 },
  "every-2-months": { label: "Every 2 months", months: 2, perYear: 6 },
  quarterly: { label: "Every 3 months", months: 3, perYear: 4 },
  "every-6-months": { label: "Every 6 months", months: 6, perYear: 2 },
  yearly: { label: "Yearly", months: 12, perYear: 1 },
};
export const FREQUENCIES = Object.keys(EVERY);
export const FREQ_LABEL = Object.fromEntries(FREQUENCIES.map((f) => [f, EVERY[f].label]));
export const FREQUENCY_HELP = `${FREQUENCIES.join(", ")} (quarterly = every 3 months)`;
// What's wrong with a bill about to be saved, or null. Leaving frequency out is fine: new bills default to monthly.
export const billProblem = (data) => ("frequency" in data && !FREQUENCIES.includes(data.frequency)
  ? `Unknown bill frequency ${JSON.stringify(data.frequency)}. Use one of: ${FREQUENCY_HELP}` : null);
export const billMonthly = (b) => (Number(b.amount) * EVERY[b.frequency]?.perYear) / 12;

// First payment date on or after `today`, stepping from start_date by the bill's frequency.
export function nextDue(bill, today = isoDate()) {
  let d = new Date(bill.start_date + "T12:00:00");
  const t = new Date(today + "T12:00:00");
  const day = d.getDate();
  for (let i = 0; d < t && i < 5000; i++) {
    if (bill.frequency === "weekly") d.setDate(d.getDate() + 7);
    else {
      const step = EVERY[bill.frequency]?.months;
      // clamp to month end so a 31st bill lands on 30th/28th instead of rolling over
      const n = new Date(d.getFullYear(), d.getMonth() + step, 1, 12);
      n.setDate(Math.min(day, new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate()));
      d = n;
    }
  }
  return isoDate(d);
}

// ---- net worth ----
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

// Net worth on every date any balance was recorded, carrying each account's last known balance forward.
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

// Every date a bill comes out within month `key` ('YYYY-MM'); weekly bills can land 4-5 times.
export function dueDatesInMonth(bill, key) {
  const out = [];
  const { start, end } = periodRange(key);
  let d = nextDue(bill, start);
  while (d <= end) {
    out.push(d);
    const next = new Date(d + "T12:00:00");
    next.setDate(next.getDate() + 1);
    d = nextDue(bill, isoDate(next));
  }
  return out;
}

// Colours from the ledger-and-coins world. Mid-tones so they read on both light and dark surfaces.
export const PALETTE = [
  { id: "brass", label: "Brass", hex: "#c8902e" },
  { id: "terracotta", label: "Terracotta", hex: "#c8553d" },
  { id: "sage", label: "Sage", hex: "#6b9a6e" },
  { id: "slate", label: "Slate blue", hex: "#5b7fa6" },
  { id: "plum", label: "Plum", hex: "#8e5f8f" },
  { id: "teal", label: "Teal", hex: "#3f9a96" },
  { id: "rose", label: "Rose", hex: "#c46b84" },
];
// Extra colours for account cards, closer to real bank cards. Kept out of PALETTE so pots' automatic colours don't shift.
export const CARD_COLORS = [...PALETTE,
  { id: "coral", label: "Coral", hex: "#f0594a" }, { id: "purple", label: "Purple", hex: "#55308f" },
  { id: "blue", label: "Blue", hex: "#2a8fd0" }, { id: "navy", label: "Navy", hex: "#24476f" },
  { id: "green", label: "Green", hex: "#2f9160" }, { id: "charcoal", label: "Charcoal", hex: "#3a3f48" },
];
const HEX = Object.fromEntries(CARD_COLORS.map((c) => [c.id, c.hex]));
// A pot without a chosen colour gets one from its position, so colours stay stable and varied.
export const potColor = (pot, index = 0) => HEX[pot?.color] || PALETTE[index % PALETTE.length].hex;
export const colorHex = (id, fallback) => HEX[id] || fallback;

// Weeks of spending left in the month from `today` (today counts). Past months 0, future months the whole month.
export function weeksLeft(key, today = isoDate()) {
  const { start, end } = periodRange(key);
  if (today > end) return 0;
  const from = today < start ? start : today;
  return Math.max(1, Math.ceil((daysBetween(from, end) + 1) / 7));
}

// Who moves what into the joint account. mode "equal" = 50/50, "income" = in proportion to income.
export function jointSplit(total, incomeA, incomeB, mode = "equal") {
  const share = mode === "income" && incomeA + incomeB > 0 ? incomeA / (incomeA + incomeB) : 0.5;
  const a = Math.round(total * share * 100) / 100;
  return { a, b: Math.round((total - a) * 100) / 100 };
}

// The weekly check-in day (0 = Sunday … 6 = Saturday, Friday by default). Set from the reminders setting, like setPayday.
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
let CHECKIN_DAY = 5;
export const setCheckinDay = (d) => { CHECKIN_DAY = d == null || !(Number(d) >= 0 && Number(d) <= 6) ? 5 : Number(d); };
export const checkinDayName = () => DAYS[CHECKIN_DAY];

// Most recent check-in day on or before today: the start of the current check-in week.
export function checkinWeekStart(today = isoDate(), day = CHECKIN_DAY) {
  const d = new Date(today + "T12:00:00");
  d.setDate(d.getDate() - ((d.getDay() - day + 7) % 7));
  return isoDate(d);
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

// ---- bills that pay off a debt ----
// A bill with a debt_id takes its amount off that account each time it's ticked as paid. Each payment is its own row in
// account_balances: `paid` is what came out and `rate` the debt's % a year at the time. Rows without `paid` are balances someone
// typed in, and those are the truth from their date. The server (saveRow) keeps the payment rows right with the functions below.

// Why a bill can't pay off this account, or null.
export const debtProblem = (account) => (!account || !isDebt(account.type)
  ? "A bill can only pay off a loan, mortgage or credit card account"
  : account.type === "mortgage" && account.apr == null
    ? `Set the interest rate on ${account.name || "the mortgage"} first (0 if there is none), so interest isn't counted as money paid off`
    : null);

// What each payment row's balance should be, worked out from the last typed balance before it: Map of row id -> what's owed after it.
//  - Interest builds up daily on what's owed since the last typed balance or payment, and a payment covers that before anything
//    comes off. Two payments in a month each cover only the days since the one before, so no interest is taken twice.
//  - A payment on or before the date of a typed balance is already in it, so it takes nothing more off.
//  - null = no typed balance to start from: the row shouldn't be there.
export function debtBalances(rows) {
  const at = (r) => +new Date(r.created_at);
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date) || at(a) - at(b));
  const typed = new Map(); // date -> the last balance typed for it
  for (const r of sorted) if (r.paid == null) typed.set(r.date, Number(r.balance));
  const out = new Map();
  let owed = null, since = null, interest = 0;
  for (const r of sorted) {
    if (typed.has(r.date)) { owed = typed.get(r.date); interest = 0; }
    else if (owed != null) {
      const paid = Math.max(0, Number(r.paid));
      interest += owed * (Number(r.rate) || 0) / 100 * daysBetween(since, r.date) / 365;
      const covered = Math.min(paid, interest);
      interest -= covered;
      owed = Math.max(0, Math.round((owed - (paid - covered)) * 100) / 100);
    }
    since = r.date;
    if (r.paid != null) out.set(r.id, owed);
  }
  return out;
}

// How much less is owed on open debt accounts in one month, `ahead` months from now (0 = the next one). With a monthly payment
// set: that payment less interest at the account's rate. Without one: the average fall in its balance so far.
// Nothing more comes off once a debt is cleared. Negative when a payment doesn't cover its interest.
export function debtPaydown(accounts, balances, ahead = 0) {
  return sum(accounts.filter((a) => isDebt(a.type) && !a.archived).map((a) => {
    let owed = Number(latestBalance(balances, a.id)?.balance ?? 0);
    if (a.payment == null) {
      const trend = accountPaydown(balances, a.id);
      return Math.max(0, Math.min(trend, owed - trend * ahead));
    }
    let fall = 0;
    for (let i = 0; i <= ahead; i++) {
      const next = Math.max(0, owed * (1 + (Number(a.apr) || 0) / 100 / 12) - Number(a.payment));
      fall = owed - next;
      owed = next;
    }
    return fall;
  }));
}

// ---- UK tax year allowances (2026/27 figures; update ALLOWANCES if the government changes them) ----
export const ALLOWANCES = { isa: 20000, lisa: 4000, lisaBonus: 0.25, pension: 60000 };
// Tax year containing `iso`: 6 April to 5 April.
export function taxYear(iso = isoDate()) {
  const y = Number(iso.slice(0, 4));
  const startYear = iso.slice(5) >= "04-06" ? y : y - 1;
  return { start: `${startYear}-04-06`, end: `${startYear + 1}-04-05`, label: `${startYear}/${String(startYear + 1).slice(2)}` };
}

// Months and total interest to clear `balance` paying `payment` a month at `apr` % a year.
// Returns null if the payment never clears it (it doesn't cover the interest). Capped at 50 years.
export function payoff(balance, payment, apr = 0) {
  const r = (Number(apr) || 0) / 100 / 12;
  let bal = Number(balance), interest = 0, months = 0;
  if (bal <= 0) return { months: 0, interest: 0 };
  if (!(payment > 0)) return null;
  while (bal > 0.005) {
    const charge = bal * r;
    if (payment <= charge) return null;
    interest += charge;
    bal = bal + charge - payment;
    if (++months > 600) return null;
  }
  return { months, interest };
}

// Monthly fall in one debt account's balance from its history (first to last record).
export function accountPaydown(balances, accountId) {
  const rows = balances.filter((b) => b.account_id === accountId).sort((x, y) => x.date.localeCompare(y.date));
  if (rows.length < 2) return 0;
  const months = Math.max(1, daysBetween(rows[0].date, rows.at(-1).date) / 30.44);
  return Math.max(0, (Number(rows[0].balance) - Number(rows.at(-1).balance)) / months);
}

// Food shop: merge each meal's ingredients (one per line, optional leading count like "2 onions" or "2x onion")
// into one shopping list. Same name (ignoring case) is added up: [{ key, name, qty }].
export function shoppingList(meals) {
  const out = new Map();
  for (const m of meals) for (const raw of (m.ingredients || "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const [, n, rest] = line.match(/^(\d+(?:\.\d+)?)\s*x?\s+(.+)$/i) || [, "1", line];
    const key = rest.toLowerCase();
    const item = out.get(key) || { key, name: rest, qty: 0 };
    item.qty += Number(n);
    out.set(key, item);
  }
  return [...out.values()].sort((a, b) => a.key.localeCompare(b.key));
}

// n random meals (Fisher–Yates). Avoids `avoid` (e.g. last week's) when there are enough others.
export function pickMeals(meals, n, avoid = [], rand = Math.random) {
  const shuffle = (xs) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const fresh = meals.filter((m) => !avoid.includes(m.id));
  return [...shuffle(fresh), ...shuffle(meals.filter((m) => avoid.includes(m.id)))].slice(0, n);
}

// Which part of the shop an ingredient is in, from its name. First match wins, so tins/sauces are checked
// before meat and veg ("chicken stock", "chopped tomatoes", "coconut milk" are cupboard).
// ponytail: keyword list, anything unknown goes to Other; per-item override if that gets annoying.
export const AISLES = ["Fruit & veg", "Meat & fish", "Dairy & eggs", "Bakery", "Cupboard", "Frozen", "Household", "Other"];
const AISLE_WORDS = [
  ["Household", "loo roll|toilet|kitchen roll|washing|soap|bin bag|foil|cling|toothpaste|shampoo|bleach|sponge|dishwasher|tissue|nappies|wipes"],
  ["Frozen", "frozen|ice cream|ice|peas|chips|fish fingers"],
  ["Cupboard", "soup|mayo|ketchup|mustard|stock|gravy|sauce|paste|seasoning|granules|tin|chopped tomatoes|passata|beans|coconut|tuna|sweetcorn|rice|pasta|spaghetti|penne|noodle|cereal|oats|tea|coffee|flour|sugar|oil|vinegar|stuffing|salsa|soy|spice|herbs|crisps|biscuits|jam|honey|peanut|lentils|chickpeas|squash|juice"],
  ["Meat & fish", "chicken|beef|mince|lamb|pork|sausage|bacon|ham|salmon|fish|cod|haddock|prawn|turkey|steak|pepperoni|chorizo|gammon|duck"],
  ["Dairy & eggs", "milk|cheese|cheddar|mozzarella|parmesan|halloumi|feta|butter|yog|cream|egg|creme fraiche"],
  ["Bakery", "bread|wrap|naan|roll|bagel|pitta|croissant|pizza base|crumpet|muffin|tortilla"],
  ["Fruit & veg", "onion|garlic|potato|carrot|broccoli|pepper|lemon|lime|apple|banana|tomato|salad|lettuce|cucumber|mushroom|spinach|courgette|avocado|berr|grape|orange|ginger|chilli|coriander|basil|parsley|veg|leek|cabbage|cauliflower|celery|pear|melon|kale|beansprout"],
].map(([aisle, words]) => [aisle, new RegExp(`\\b(?:${words})`, "i")]);
export const aisleOf = (name) => AISLE_WORDS.find(([, re]) => re.test(name))?.[0] ?? "Other";

// Routine: baseline items are ticked once a day, desirables count ticks across the week (Mon–Sun) towards a target.
export const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return isoDate(d); };
export const weekStart = (iso) => addDays(iso, -((new Date(iso + "T12:00:00").getDay() + 6) % 7)); // Monday
// ticks for one person, as a Set of "itemId|date"
export const tickSet = (ticks, owner) => new Set(ticks.filter((t) => t.owner === owner).map((t) => `${t.item_id}|${t.date}`));
// How many times a weekly item was done in the week containing `iso`. Auto items: the check-in counts once.
export function weekCount(item, set, iso, checkinLast = "") {
  const start = weekStart(iso);
  if (item.auto === "checkin" && checkinLast >= start && checkinLast <= addDays(start, 6)) return 1;
  let n = 0;
  for (let i = 0; i < 7; i++) if (set.has(`${item.id}|${addDays(start, i)}`)) n++;
  return n;
}
// Share of the daily items done on a day (0–1), or null when there are none.
export function dayScore(daily, set, iso) {
  if (!daily.length) return null;
  return daily.filter((i) => set.has(`${i.id}|${iso}`)).length / daily.length;
}
// Days in a row with at least one thing ticked: showing up counts, a full day isn't needed ("Full days" counts those).
// Today joins once something's ticked, so an untouched today doesn't break a streak that ran up to yesterday:
// { days, today: whether today is part of it }.
export const showedUp = (daily, set, d) => dayScore(daily, set, d) > 0;
export function streak(daily, set, today = isoDate()) {
  if (!daily.length) return { days: 0, today: false };
  const done = showedUp(daily, set, today);
  let days = 0;
  for (let d = done ? today : addDays(today, -1); showedUp(daily, set, d) && days < 3660; d = addDays(d, -1)) days++;
  return { days, today: done };
}

// "Water, 6k steps and Cook" (at most three names, then "and 2 more")
const listOf = (names) => (names.length <= 3 ? names.join(", ").replace(/, ([^,]*)$/, " and $1")
  : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`);
// The evening routine nudge for one person: null when everything's ticked. Mentions a streak worth keeping.
export function routineNudge(name, daily, set, today = isoDate()) {
  const left = daily.filter((i) => !set.has(`${i.id}|${today}`));
  if (!left.length) return null;
  const hi = name ? `${name}, ` : "";
  const { days, today: kept } = streak(daily, set, today);
  const what = listOf(left.map((i) => i.name.toLowerCase().replace(/^./, (c) => c.toUpperCase())));
  if (days >= 2 && !kept) return { title: `Keep your ${days}-day streak going`, body: `${hi}tick any one of ${what} to keep it.` };
  if (left.length === daily.length) return { title: "🌙 Quick routine check", body: `${hi}nothing ticked yet today. A couple of minutes now and you're sorted.` };
  if (left.length === 1) return { title: "🌙 One more for today", body: `${hi}just ${what} left. Nearly there!` };
  return { title: "🌙 Nearly there", body: `${hi}${what} still to tick off today.` };
}

// ---- which reminders each person gets ----
// The reminders setting holds each person's own choices under "a" and "b". Before that there was one choice for the house
// (still on the setting itself), which counts for whoever hasn't chosen. To-dos and bills start off, so an update adds no noise.
export const REMINDERS = { checkin: true, payday: true, routine: true, todos: false, bills: false, backup: true };
export const wantsReminder = (cfg, owner, kind) => cfg?.[owner]?.[kind] ?? cfg?.[kind] ?? REMINDERS[kind];

// The one morning message: to-dos due today or overdue, and bills due tomorrow that aren't ticked off. Null if there are none.
// owner: a person gets their own things and joint ones; "joint" gets only joint ones (for ntfy, which others may be able to read).
export function morningNote({ owner, todos = [], bills = [], payments = [], today = isoDate(), amounts = true }) {
  const mine = (r) => r.owner === owner || r.owner === "joint";
  const open = todos.filter((t) => mine(t) && t.status !== "done" && t.due && t.due <= today).sort((x, y) => x.due.localeCompare(y.due));
  const tomorrow = addDays(today, 1);
  const due = bills.filter((b) => mine(b) && b.active && nextDue(b, tomorrow) === tomorrow
    && !payments.some((p) => p.bill_id === b.id && p.due_date === tomorrow));
  if (!open.length && !due.length) return null;
  const price = (n) => (Number.isInteger(Number(n)) ? money0(n) : money(n));
  const part = (label, names) => (names.length ? `${label}: ${listOf(names)}.` : "");
  const body = [
    part("Due today", open.filter((t) => t.due === today).map((t) => t.title)),
    part("Overdue", open.filter((t) => t.due < today).map((t) => t.title)),
    part("Tomorrow", due.map((b) => (amounts ? `${b.name} ${price(b.amount)}` : b.name))),
  ].filter(Boolean).join(" ");
  if (!due.length) return { title: open.length === 1 ? "A to-do for today" : `${open.length} to-dos for today`, body, path: "/todos" };
  if (!open.length) return { title: due.length === 1 ? "A bill is due tomorrow" : `${due.length} bills are due tomorrow`, body, path: "/bills" };
  return { title: "To-dos and bills", body, path: "/" };
}

// ---- bank CSV import (Friday check-in) ----
// Plain CSV with quotes; the delimiter (comma, semicolon or tab) is guessed from the header line.
export function parseCsv(text) {
  const src = text.replace(/^﻿/, "");
  const head = src.split(/\r?\n/, 1)[0];
  const delim = [",", ";", "\t"].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

// "1,234.56", "1.234,56", "-£12.00", "(12.00)", "12,5" -> number (NaN if it isn't one)
export function parseAmount(s) {
  let t = String(s ?? "").trim();
  const neg = /^\(.*\)$/.test(t) || /^-|-$|^−/.test(t.replace(/[^\d.,()−-]/g, ""));
  t = t.replace(/[^\d.,]/g, "");
  if (!t) return NaN;
  const lastDot = t.lastIndexOf("."), lastComma = t.lastIndexOf(",");
  if (lastComma > lastDot && t.length - lastComma <= 3) t = t.replace(/\./g, "").replace(",", "."); // decimal comma
  else t = t.replace(/,/g, "");
  const n = Number(t);
  return neg ? -n : n;
}

// "2026-01-31", "31/01/2026", "01/31/2026", "31.01.26", "31 Jan 2026" -> "2026-01-31" (null if unknown).
// Day/month order: whichever the numbers prove, otherwise month-first only when `monthFirst` (US-style locales).
export function parseDate(s, monthFirst = false) {
  const t = String(s ?? "").trim();
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) {
    let [, a, b, y] = m.map(Number);
    if (y < 100) y += 2000;
    const [d, mo] = a > 12 ? [a, b] : b > 12 ? [b, a] : monthFirst ? [b, a] : [a, b];
    return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(mo)}-${pad(d)}` : null;
  }
  m = t.match(/^(\d{1,2})[ -]([A-Za-z]{3})[a-z]*[ -](\d{2,4})/);
  if (m) {
    const mo = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(m[2].toLowerCase()) + 1;
    const y = Number(m[3]) < 100 ? Number(m[3]) + 2000 : Number(m[3]);
    return mo ? `${y}-${pad(mo)}-${pad(m[1])}` : null;
  }
  return null;
}

// Bank export -> money going out: [{ date, note, amount }] with amount > 0.
// Finds the columns by their header names. One signed "Amount" column: whichever sign most rows have is
// treated as spending (most banks show spends as negative, some card exports as positive).
// Separate "Paid out"/"Debit" columns are taken as they are. Throws a readable message if it can't tell.
export function parseBankCsv(text, monthFirst = false) {
  const [header, ...rows] = parseCsv(text);
  if (!header || !rows.length) throw new Error("That file has no rows");
  const h = header.map((x) => x.trim().toLowerCase());
  const col = (re) => h.findIndex((x) => re.test(x));
  const date = col(/date|datum|fecha|^data/);
  const note = [col(/^(description|name|payee|merchant|narrative|details|memo)/), col(/description|payee|merchant|name|reference|details|memo|text|beschreibung|verwendungszweck|libell|concepto|omschrijving|beskrivning/)].find((i) => i >= 0);
  const out = col(/paid out|money out|debit|withdrawal|spent|outgoing/);
  const amount = col(/^amount|amount$|^value$|betrag|montant|importe|bedrag|belopp/);
  if (date < 0 || (out < 0 && amount < 0)) throw new Error("Couldn't find the date and amount columns. The first row should be headings like Date, Description, Amount");
  const parsed = rows.map((r) => ({ date: parseDate(r[date], monthFirst), note: (r[note] ?? "").trim().replace(/\s+/g, " "),
    value: out >= 0 ? parseAmount(r[out]) : parseAmount(r[amount]) })).filter((r) => r.date && Number.isFinite(r.value) && r.value !== 0);
  let sign = 1;
  if (out < 0) sign = parsed.filter((r) => r.value < 0).length >= parsed.filter((r) => r.value > 0).length ? -1 : 1;
  else sign = parsed.some((r) => r.value > 0) ? 1 : -1; // a "paid out" column may show -12.00 or 12.00
  return parsed.filter((r) => r.value * sign > 0).map((r) => ({ date: r.date, note: r.note, amount: Math.round(Math.abs(r.value) * 100) / 100 }));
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

// Longest run of days in a row with the whole baseline ticked, between two dates (inclusive).
export function longestStreak(daily, set, from, to) {
  if (!daily.length) return 0;
  let best = 0, run = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    run = showedUp(daily, set, d) ? run + 1 : 0;
    if (run > best) best = run;
  }
  return best;
}

// Weekly pot pace: spending so far against an even spread of the budget across the month.
// points: one per day with `pace` (where an even spread would be by the end of that day) and `spent`
// (cumulative, null after today). diff > 0 means under pace (money in hand), < 0 means ahead of it.
export function potPace({ budget, spends, start, end, today = isoDate() }) {
  const days = [];
  for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
  const n = days.length || 1;
  const byDay = {};
  for (const s of spends) if (s.amount > 0) byDay[s.date < start ? start : s.date] = (byDay[s.date < start ? start : s.date] || 0) + Number(s.amount);
  let run = 0;
  const points = days.map((date, i) => {
    run += byDay[date] || 0;
    return { date, pace: (budget * (i + 1)) / n, spent: date <= today ? run : null };
  });
  const upTo = points.filter((p) => p.date <= today).at(-1) ?? points[0];
  const spent = upTo && upTo.date <= today ? upTo.spent : 0;
  const expected = upTo && upTo.date <= today ? upTo.pace : 0;
  return { points, expected, spent, diff: expected - spent };
}

// Joint account through a budget month: start from `opening`, money in on each person's payday,
// bills and costs out on their dates (money in lands before money out on the same day).
// Returns end-of-day balances, the lowest point, and the moves in date order.
export function jointCashFlow({ start, end, opening = 0, moves }) {
  const clamp = (d) => (d < start ? start : d > end ? end : d);
  const sorted = moves.map((m) => ({ ...m, date: clamp(m.date) }))
    .sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
  const points = [];
  let bal = opening, i = 0, low = null;
  for (let d = start; d <= end; d = addDays(d, 1)) {
    for (; i < sorted.length && sorted[i].date === d; i++) bal = Math.round((bal + sorted[i].amount) * 100) / 100;
    points.push({ date: d, balance: bal });
    if (!low || bal < low.balance) low = { date: d, balance: bal }; // lowest end-of-day balance
  }
  return { points, low, moves: sorted, closing: bal };
}

// Month-by-month balance of a debt being paid off: [balance after month 1, month 2, …] until it clears
// (or `cap` months). Empty if it never clears at this payment.
export function debtSchedule(balance, payment, apr = 0, cap = 360) {
  const r = (Number(apr) || 0) / 100 / 12;
  let bal = Number(balance);
  const out = [];
  if (bal <= 0 || !(payment > 0) || payment <= bal * r) return out;
  while (bal > 0.005 && out.length < cap) {
    bal = Math.max(0, bal + bal * r - payment);
    out.push(Math.round(bal * 100) / 100);
  }
  return out;
}

// Is version a ("1.10.0") newer than b? Numbers only, so 1.10 beats 1.9.
export function newerVersion(a, b) {
  const [x, y] = [a, b].map((v) => String(v).split(".").map((n) => parseInt(n, 10) || 0));
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

// What to warn about, from the backup worker's status (see backup.js): null if all is well, or if there's no worker to hear from.
// One bad night isn't worth a warning, two are.
export function backupProblem(status, now = new Date()) {
  if (!status?.seen) return null;
  if (!status.lastOk) return status.error ? "Backups aren't working yet" : null;
  return now - new Date(status.lastOk) > 48 * 3600e3 ? `No backup since ${dateLabel(isoDate(new Date(status.lastOk)))}` : null;
}
