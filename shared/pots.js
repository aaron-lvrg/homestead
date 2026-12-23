import { addDays, addMonths, daysBetween, isoDate, monthLabel } from "./dates.js";
import { sum } from "./format.js";
import { monthKey } from "./paydays.js";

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
