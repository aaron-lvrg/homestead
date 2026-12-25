import { addDays, addMonths, daysBetween, isoDate, monthLabel } from "./dates.js";
import { sum } from "./format.js";
import { inPeriod, monthKey, periodKeyFor } from "./paydays.js";

// Months until `balance` reaches `target`, adding `monthly` and earning `rate` % a year (compounded monthly).
// `wait`: months before the first top-up goes in (see startWait).
export function monthsTo(balance, target, monthly, rate = 0, wait = 0) {
  if (balance >= target) return 0;
  const r = (Number(rate) || 0) / 100 / 12;
  if (!r) return monthly > 0 ? Math.ceil((target - balance) / monthly) + wait : Infinity;
  let b = balance, n = 0;
  while (b < target - 0.005) { b = b * (1 + r) + (n >= wait ? monthly || 0 : 0); if (++n > 1200) return Infinity; } // 100 years: never
  return n;
}

export function eta(months, fromKey = monthKey()) {
  if (months === 0) return "Ready now";
  if (months === Infinity) return "No monthly amount set";
  return `${monthLabel(addMonths(fromKey, months), true)} (${months} month${months > 1 ? "s" : ""})`;
}

// A pot can start on a later day. A Savings line in the budget is a plan for that month, so it counts whatever the start date says.
export const startsLater = (pot, today = isoDate()) => !pot.monthly_from_budget && !!pot.start_date && pot.start_date > today;

// Months with no top-up before the first one. Starting next month is no wait: the count begins then anyway.
export function startWait(pot, today = isoDate()) {
  if (!startsLater(pot, today)) return 0;
  const first = periodKeyFor(pot.start_date);
  let n = 0;
  for (let k = addMonths(periodKeyFor(today), 1); k < first; k = addMonths(k, 1)) n++;
  return n;
}

export const TOPUP_NOTE = "Monthly top-up";
// Money in that isn't this month's saving: what a new pot started with, interest, a corrected balance, last month's leftovers.
const NOT_A_TOPUP = /^(starting balance$|balance went up$|interest\b|left over from )/i;

// What one person puts in a month: their own budget lines and any joint ones, or all of a pot that's theirs or joint. No `who` = both of you.
export function topupFor(pot, who) {
  if (!who) return pot.monthly;
  if (pot.shares) return pot.shares[who] + pot.shares.joint;
  return pot.owner === who || pot.owner === "joint" ? pot.monthly : 0;
}

// Pots still waiting for this month's money, from both of you or just `who`. Each has `due`, `moved` (already put in, however it was
// added) and `left`. A person is never asked for more than the pot is short, so money nobody's name is on still counts.
export function pendingTopups(entries, pots, { who, key = monthKey(), today = isoDate() } = {}) {
  return pots.filter((p) => topupFor(p, who) > 0 && !startsLater(p, today)).map((p) => {
    const topups = entries.filter((e) => e.pot_id === p.id && e.amount > 0 && inPeriod(e.date, key) && !NOT_A_TOPUP.test(e.note?.trim() ?? ""));
    const due = topupFor(p, who), short = p.monthly - sum(topups, "amount");
    const left = Math.round(Math.min(who ? due - sum(topups.filter((e) => e.paid_by === who), "amount") : short, short) * 100) / 100;
    return { ...p, due, left, moved: Math.round((due - left) * 100) / 100 };
  }).filter((p) => p.left > 0);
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
export function goalStatus({ target, target_date, done }, balance, monthly, today = isoDate(), rate = 0, wait = 0) {
  if (done) return { state: "done" };
  if (!(target > 0)) return { state: "no-target" };
  if (balance >= target) return { state: "ready" };
  if (!target_date) return { state: "no-date" };
  const monthsLeft = Math.max(1, Math.round(daysBetween(today, target_date) / 30.44) - wait);
  // with interest, the balance grows on its own and each payment earns for the months after it
  const r = (Number(rate) || 0) / 100 / 12, g = (1 + r) ** monthsLeft;
  const needMonthly = Math.max(0, r ? (target - balance * g) * r / (g - 1) : (target - balance) / monthsLeft);
  return { state: monthly >= needMonthly - 0.005 ? "on-track" : "behind", needMonthly, monthsLeft };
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
