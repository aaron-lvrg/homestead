import assert from "node:assert/strict";
import { test } from "node:test";
import { morningNote, routineNudge, wantsReminder } from "../shared/reminders.js";
import { tickSet } from "../shared/routine.js";

test("routine nudge wording", () => {
  const daily = [{ id: "w", name: "Water" }, { id: "s", name: "6k steps" }, { id: "c", name: "Cook" }, { id: "h", name: "Hygiene" }];
  const day = (d, ids) => ids.map((id) => ({ item_id: id, owner: "a", date: d }));
  const all = ["w", "s", "c", "h"];
  const set = (ticks) => tickSet(ticks, "a");
  assert.equal(routineNudge("Sam", daily, set(day("2026-11-29", all)), "2026-11-29"), null);
  assert.deepEqual(routineNudge("Sam", daily, set([]), "2026-11-29").title, "🌙 Quick routine check");
  assert.deepEqual(routineNudge("Alex", daily, set(day("2026-11-29", ["w", "s", "c"])), "2026-11-29"),
    { title: "🌙 One more for today", body: "Alex, just Hygiene left. Nearly there!" });
  assert.equal(routineNudge("", daily, set(day("2026-11-29", ["w"])), "2026-11-29").body, "6k steps, Cook and Hygiene still to tick off today.");
  const streaky = set([...day("2026-11-27", ["w"]), ...day("2026-11-28", all)]);
  assert.deepEqual(routineNudge("Sam", daily, streaky, "2026-11-29"),
    { title: "Keep your 2-day streak going", body: "Sam, tick any one of Water, 6k steps, Cook and 1 more to keep it." });
  assert.equal(routineNudge("Sam", daily, set([...day("2026-11-28", all), ...day("2026-11-29", ["w"])]), "2026-11-29").title, "🌙 Nearly there");
});

test("each person chooses their reminders, and the old household choice still counts", () => {
  assert.equal(wantsReminder({}, "a", "payday"), true);
  assert.equal(wantsReminder({}, "a", "todos"), false); // new kinds that would add noise start off
  assert.equal(wantsReminder({ payday: false }, "b", "payday"), false); // turned off before each person had a choice
  const cfg = { payday: false, a: { payday: true, bills: true } };
  assert.deepEqual(["a", "b"].map((o) => wantsReminder(cfg, o, "payday")), [true, false]);
  assert.deepEqual(["a", "b"].map((o) => wantsReminder(cfg, o, "bills")), [true, false]);
});

test("the morning message", () => {
  const today = "2026-12-23";
  const todo = (title, owner, due, status = "todo") => ({ title, owner, due, status });
  const bill = (id, name, owner, start_date, amount = 32, active = true) => ({ id, name, owner, start_date, amount, active, frequency: "monthly" });
  const todos = [todo("Call the plumber", "a", today), todo("Post parcel", "b", today), todo("Book MOT", "joint", "2026-12-20"),
    todo("Later", "a", "2026-12-24"), todo("Finished", "a", today, "done"), todo("Some day", "a", null)];
  const bills = [bill("1", "Broadband", "joint", "2026-11-24"), bill("2", "Gym", "b", "2026-10-24", 19.5), bill("3", "Rent", "joint", "2026-11-23"),
    bill("4", "Old", "joint", "2026-11-24", 5, false)];
  const note = (more) => morningNote({ owner: "a", todos, bills, today, ...more });
  assert.deepEqual(note(), { title: "To-dos and bills", path: "/", body: "Due today: Call the plumber. Overdue: Book MOT. Tomorrow: Broadband £32." });
  assert.equal(note({ owner: "b" }).body, "Due today: Post parcel. Overdue: Book MOT. Tomorrow: Broadband £32 and Gym £19.50.");
  assert.equal(note({ owner: "joint", amounts: false }).body, "Overdue: Book MOT. Tomorrow: Broadband."); // ntfy: joint things, no amounts
  assert.deepEqual(note({ todos: [] }), { title: "A bill is due tomorrow", path: "/bills", body: "Tomorrow: Broadband £32." });
  assert.equal(note({ bills: [] }).title, "2 to-dos for today");
  assert.equal(note({ todos: [], payments: [{ bill_id: "1", due_date: "2026-12-24" }] }), null); // already ticked off
  assert.equal(note({ todos: [], bills: [] }), null);
});
