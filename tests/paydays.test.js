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

test("a last Friday that's a bank holiday is paid the working day before", () => {
  const friday = (ym) => paydayFor({ type: "last-friday" }, ym);
  assert.equal(friday("2026-12"), "2026-12-24"); // Christmas Day
  assert.equal(friday("2027-03"), "2027-03-25"); // Good Friday
  assert.equal(friday("2027-01"), "2027-01-29");
  assert.equal(paydayFor({ type: "last-working" }, "2024-03"), "2024-03-28"); // Good Friday was the 29th
  setPayday({ a: { type: "last-friday" }, b: { type: "last-working" } });
  assert.deepEqual(periodRange("2026-12"), { start: "2026-11-27", end: "2026-12-23" });
  assert.equal(periodKeyFor("2026-12-24"), "2027-01"); // money moved that day is January's
  setPayday(null);
});

test("paid on a set date", () => {
  const on = (rule, ym) => paydayFor({ type: "day", ...rule }, ym);
  assert.equal(on({}, "2027-01"), "2027-01-25"); // just picked, no day typed yet: the 25 that the box shows
  assert.equal(on({ day: 25 }, "2026-12"), "2026-12-25");
  assert.equal(on({ day: 25, weekend: true }, "2026-12"), "2026-12-24"); // Christmas Day
  assert.equal(on({ day: 28, weekend: true }, "2026-12"), "2026-12-24"); // Boxing Day is a Saturday, so Monday 28th is a holiday
  assert.equal(on({ day: 1, weekend: true }, "2027-01"), "2026-12-31"); // New Year's Day
  assert.equal(on({ day: 3, weekend: true }, "2027-05"), "2027-04-30"); // early May bank holiday
  setPayday({ a: { type: "day", weekend: true }, b: { type: "last-working" } });
  assert.equal(monthKey(new Date(2026, 11, 25)), "2027-01");
  setPayday(null);
});

test("every month has its own days, whatever day you're paid", () => {
  for (const day of [1, 2, 3, 14, 15, 16, 17, 18, 25]) for (const b of [null, { type: "last-working" }]) {
    setPayday({ a: { type: "day", day, weekend: true }, b });
    for (let y = 2026; y < 2031; y++) for (let m = 1; m < 12; m++) {
      const [one, next] = [m, m + 1].map((n) => periodRange(`${y}-${String(n).padStart(2, "0")}`));
      assert.equal(+new Date(next.start) - +new Date(one.end), 864e5, `paid on ${day}, ${y}-${m}`);
    }
  }
  setPayday({ day: 15, weekend: true });
  assert.deepEqual(periodRange("2027-09"), { start: "2027-08-13", end: "2027-09-14" }); // the 15th is a Sunday
  setPayday(null);
});
