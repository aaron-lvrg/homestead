import { dueDatesInMonth } from "../../../shared/bills.js";
import { paymentFor } from "../../../shared/budget.js";
import { addMonths, checkinWeekStart, daysBetween, isoDate } from "../../../shared/dates.js";
import { periodKeyFor } from "../../../shared/paydays.js";

// Weekly routine (on the check-in day, Friday by default): go through the week's transactions together and log them against the flexible lines.
export const CHECKIN_KEY = "checkin-last";
export const checkedInThisWeek = (setting, today = isoDate()) => (setting(CHECKIN_KEY, "") || "") >= checkinWeekStart(today);

// Bills due in the last five weeks that haven't been confirmed yet (carried over until you do),
// plus the ones confirmed during this check-in week so you can see and undo them.
// 35-day lookback keeps old unticked bills from piling up forever; widen it if you skip check-ins for months
export function billsToConfirm(db, visible, today = isoDate()) {
  const since = checkinWeekStart(today);
  const key = periodKeyFor(today);
  // sample bills are all ticked the moment they load, so go by the date they were ticked up to
  const sampleTo = db.settings?.find((s) => s.id === "demo")?.value?.tickedTo ?? "";
  return visible(db.bills).filter((b) => b.active)
    .flatMap((b) => [...dueDatesInMonth(b, addMonths(key, -1)), ...dueDatesInMonth(b, key)]
      .filter((d) => d <= today && daysBetween(d, today) <= 35)
      .map((date) => ({ bill: b, date, payment: paymentFor(db, b.id, date) })))
    .filter((i) => !i.payment || (i.payment.created_at.slice(0, 10) >= since && i.date >= sampleTo))
    .sort((a, b) => a.date.localeCompare(b.date));
}
