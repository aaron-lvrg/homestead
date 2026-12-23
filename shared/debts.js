import { isDebt, latestBalance } from "./accounts.js";
import { daysBetween } from "./dates.js";
import { sum } from "./format.js";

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
