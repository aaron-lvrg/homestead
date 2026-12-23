import assert from "node:assert/strict";
import { test } from "node:test";
import { dueDatesInMonth } from "../shared/bills.js";
import { isCalendarMonths, monthKey, paydayFor, periodKeyFor, periodRange, setPayday } from "../shared/paydays.js";

test("payday months", () => {
  setPayday({ day: 25 });
  assert.deepEqual(periodRange("2026-11"), { start: "2026-10-25", end: "2026-11-24" });
  assert.equal(monthKey(new Date(2026, 10, 25)), "2026-12"); // paid 25 Nov -> December's money
  assert.equal(periodKeyFor("2026-11-15"), "2026-11");
  assert.deepEqual(dueDatesInMonth({ start_date: "2026-01-01", frequency: "monthly" }, "2026-11"), ["2026-11-01"]);
  setPayday({ day: 25, weekend: true }); // 25 Oct 2026 is a Sunday -> paid Friday 23rd
  assert.equal(periodRange("2026-11").start, "2026-10-23");
  setPayday({ day: 5 });
  assert.deepEqual(periodRange("2026-11"), { start: "2026-11-05", end: "2026-12-04" });
  setPayday({ day: 1 });
  assert.deepEqual(periodRange("2026-02"), { start: "2026-02-01", end: "2026-02-28" });
  // Sam: last Friday, Alex: last working day. Month starts on whichever is first.
  setPayday({ a: { type: "last-friday" }, b: { type: "last-working" } });
  assert.equal(paydayFor({ type: "last-friday" }, "2026-10"), "2026-10-30");
  assert.equal(paydayFor({ type: "last-working" }, "2026-08"), "2026-08-28"); // 31 Aug 2026 is a bank holiday Monday
  assert.equal(paydayFor({ type: "last-working" }, "2026-10"), "2026-10-30"); // 31 Oct is a Saturday
  assert.equal(paydayFor({ type: "last-working" }, "2026-12"), "2026-12-31");
  assert.deepEqual(periodRange("2026-11"), { start: "2026-10-30", end: "2026-11-26" }); // next pay Fri 27 Nov
  assert.equal(monthKey(new Date(2026, 10, 27)), "2026-12");
  setPayday(null);
  assert.equal(isCalendarMonths(), true);
});
