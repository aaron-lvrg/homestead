import { billMonthly, dueDatesInMonth } from "./bills.js";
import { addMonths } from "./dates.js";
import { sum } from "./format.js";
import { inPeriod, monthKey, periodRange } from "./paydays.js";
import { NOT_A_TOPUP } from "./pots.js";

// Needs and Wants lines, and bills, can be paid from a pot (pot_id). The pot is filled on payday, and ticking the bill or
// logging the spend takes the money back out, as a pot entry that remembers what it was for.

const pence = (n) => Math.round(n * 100) / 100;
export const LINKS = ["payment_id", "spend_id", "line_id"]; // on a pot entry: set by the app, never by a request
export const isLinked = (e) => LINKS.some((k) => e[k]);
const paysOut = (l) => (l.grp === "needs" || l.grp === "wants") && !!l.pot_id;

// What a bill payment, spend or line takes out of its pot, or null. bill/line: the row's parent.
export function potEntryFor(table, row, { bill, line } = {}) {
  if (!row) return null;
  const out = (pot_id, amount, note, date) => (Number(amount) ? { pot_id, amount: -pence(Number(amount)), note, ...(date && { date }) } : null);
  if (table === "bill_payments") return row.status === "paid" && bill?.pot_id && row.due_date >= (bill.pot_since ?? "")
    ? out(bill.pot_id, row.amount ?? bill.amount, bill.name, row.due_date) : null;
  if (table === "spends") return line && paysOut(line) ? out(line.pot_id, row.amount, row.note?.trim() || line.name, row.date) : null;
  if (table === "budget_lines") return paysOut(row) && !row.weekly && row.actual != null ? out(row.pot_id, row.actual, row.name) : null;
  return null;
}
// Something already paid for before it had a pot stays as it was
export const wasCounted = (table, before) => !!before && (table === "bill_payments" ? before.status === "paid"
  : table === "budget_lines" ? before.actual != null && !before.weekly : true);
export const LINK_OF = { bill_payments: "payment_id", spends: "spend_id", budget_lines: "line_id" };

const seen = new WeakMap(); // the ids of everything the pots have paid for, worked out once for each load of the data
function paidIds(entries = []) {
  if (!seen.has(entries)) seen.set(entries, new Set(entries.flatMap((e) => LINKS.map((k) => e[k]).filter(Boolean))));
  return seen.get(entries);
}
export const lineFromPot = (db, l) => paysOut(l) && !(!l.weekly && Number(l.actual) > 0 && !paidIds(db.pot_entries).has(l.id));
const payment = (db, bill, date) => db.bill_payments.find((p) => p.bill_id === bill.id && p.due_date === date);
export function billFromPot(db, bill, date) {
  if (!bill.pot_id || date < (bill.pot_since ?? "")) return false;
  const p = payment(db, bill, date);
  return p?.status !== "paid" || Number(p.amount ?? bill.amount) === 0 || paidIds(db.pot_entries).has(p.id);
}

// Bills that don't come out every month are saved up for: what each one needs this month, so there's enough on the day.
// Whether a Needs or Wants line can be its own transfer on payday. Not when it comes from a pot, which has its own already, or when
// it's what someone pays into a shared place
export const canSeparate = (db, l) => (l.grp === "needs" || l.grp === "wants") && !lineFromPot(db, l) && (l.owner === "joint" || !l.paid_from?.trim());

// Pots to offer for something of `owner`'s: their own, then joint ones. Joint costs can come from anyone's, joint first.
// `keep` is the pot it's on now, listed whoever's it is.
export const potsFor = (pots, owner, keep) => {
  const own = (p) => (p.owner === owner ? 0 : 1);
  return pots.filter((p) => p.id === keep || (!p.locked && (owner === "joint" || p.owner === owner || p.owner === "joint"))).sort((x, y) => own(x) - own(y));
};

export const isSavedFor = (bill) => !!bill.pot_id && bill.frequency !== "monthly" && bill.frequency !== "weekly";
const AHEAD = 12;
const toPay = (db, bill, key) => dueDatesInMonth(bill, key).filter((d) => billFromPot(db, bill, d) && payment(db, bill, d)?.status !== "missed");

// What was in the pot as the month began, less last month's costs that haven't been ticked or filled in yet.
function potBefore(db, pot, key) {
  const { start } = periodRange(key), last = addMonths(key, -1), month = new Map(db.budget_lines.map((l) => [l.id, l.month]));
  const had = (db.pot_entries ?? []).filter((e) => e.pot_id === pot.id).filter((e) => (month.has(e.line_id) ? month.get(e.line_id) < key
    : e.date < start || (e.amount > 0 && !isLinked(e) && inPeriod(e.date, key) && NOT_A_TOPUP.test(e.note?.trim() ?? ""))));
  const bills = db.bills.filter((b) => b.active && b.pot_id === pot.id)
    .flatMap((b) => toPay(db, b, last).filter((d) => !payment(db, b, d)).map(() => Number(b.amount)));
  const lines = db.budget_lines.filter((l) => l.month === last && l.pot_id === pot.id && lineFromPot(db, l) && !l.weekly && l.actual == null);
  return Math.max(0, sum(had, "amount") - sum(bills) - sum(lines, "planned"));
}

// { bill id: amount } for month `key`. A pot with a goal, or that's being saved into, keeps its balance for that: its bills are spread evenly.
export function setAsides(db, key) {
  const out = new Map(), now = monthKey(), { end } = periodRange(key);
  const all = (db.bills ?? []).filter((b) => b.active && isSavedFor(b) && (b.pot_since ?? "") <= end);
  for (const id of new Set(all.map((b) => b.pot_id))) {
    const bills = all.filter((b) => b.pot_id === id), pot = db.pots.find((p) => p.id === id);
    if (!pot) continue;
    const even = pot.target > 0 || pot.monthly > 0 || db.budget_lines.some((l) => l.month === key && l.grp === "savings" && l.pot_id === id);
    if (even) { for (const b of bills) out.set(b.id, pence(billMonthly(b))); continue; }
    const due = (k) => sum(bills.flatMap((b) => toPay(db, b, k).map(() => Number(b.amount))));
    const needed = (k, had) => {
      let total = 0, most = 0;
      for (let n = 1; n <= AHEAD; n++) { total += due(addMonths(k, n - 1)); most = Math.max(most, (total - had) / n); }
      return Math.ceil(most * 100 - 1e-6) / 100;
    };
    let k = key < now ? key : now, had = potBefore(db, pot, k);
    for (; k < key; k = addMonths(k, 1)) had = Math.max(0, had + needed(k, had) - due(k));
    const need = needed(key, had), year = sum(bills.map(billMonthly));
    let left = need;
    bills.forEach((b, i) => { const part = i === bills.length - 1 ? pence(left) : pence((need * billMonthly(b)) / year); left -= part; if (part > 0) out.set(b.id, part); });
  }
  return out;
}
