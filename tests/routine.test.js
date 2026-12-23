import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, weekStart } from "../shared/dates.js";
import { dayScore, longestStreak, streak, tickSet, weekCount } from "../shared/routine.js";

test("routine", () => {
  assert.equal(weekStart("2026-11-29"), "2026-11-23"); // Sunday -> Monday before
  assert.equal(weekStart("2026-11-23"), "2026-11-23");
  assert.equal(addDays("2026-11-30", 2), "2026-12-02");
  const set = tickSet([{ item_id: "t", owner: "a", date: "2026-11-24" }, { item_id: "t", owner: "a", date: "2026-11-30" },
    { item_id: "t", owner: "b", date: "2026-11-25" }, { item_id: "w", owner: "a", date: "2026-11-24" }], "a");
  assert.equal(weekCount({ id: "t" }, set, "2026-11-29"), 1); // the 30th is next week, b's tick isn't a's
  assert.equal(weekCount({ id: "x", auto: "checkin" }, set, "2026-11-29", "2026-11-27"), 1);
  assert.equal(weekCount({ id: "x", auto: "checkin" }, set, "2026-11-29", "2026-11-20"), 0);
  assert.equal(dayScore([{ id: "t" }, { id: "w" }], set, "2026-11-24"), 1);
  assert.equal(dayScore([{ id: "t" }, { id: "w" }], set, "2026-11-25"), 0);
  assert.equal(dayScore([], set, "2026-11-25"), null);
});

test("routine streak", () => {
  const daily = [{ id: "x" }, { id: "y" }];
  const both = (d) => [{ item_id: "x", owner: "a", date: d }, { item_id: "y", owner: "a", date: d }];
  const ticks = [...both("2026-11-26"), ...both("2026-11-27"), ...both("2026-11-28"), { item_id: "x", owner: "a", date: "2026-11-29" }];
  const set = tickSet(ticks, "a");
  assert.deepEqual(streak(daily, set, "2026-11-29"), { days: 4, today: true }); // half a day still counts
  assert.deepEqual(streak(daily, set, "2026-11-30"), { days: 4, today: false }); // nothing yet today: still 4
  assert.deepEqual(streak(daily, set, "2026-12-01"), { days: 0, today: false }); // nothing on the 30th breaks it
  assert.deepEqual(streak([], set, "2026-11-29"), { days: 0, today: false });
});

test("longest streak", () => {
  const daily = [{ id: "x" }];
  const set = tickSet(["2026-11-01", "2026-11-02", "2026-11-04", "2026-11-05", "2026-11-06"].map((date) => ({ item_id: "x", owner: "a", date })), "a");
  assert.equal(longestStreak(daily, set, "2026-11-01", "2026-11-30"), 3);
  assert.equal(longestStreak(daily, set, "2026-11-01", "2026-11-02"), 2);
  assert.equal(longestStreak([], set, "2026-11-01", "2026-11-30"), 0);
});
