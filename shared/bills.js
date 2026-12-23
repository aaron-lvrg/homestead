import { isoDate } from "./dates.js";
import { periodRange } from "./paydays.js";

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
