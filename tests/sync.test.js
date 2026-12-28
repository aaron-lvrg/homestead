import assert from "node:assert/strict";
import { test } from "node:test";
import { changeWeek } from "../shared/food.js";
import { createStore } from "../src/demo/store.js";
import { createLoader, createQueue } from "../src/sync.js";

const later = () => { let done, fail; const promise = new Promise((a, b) => { done = a; fail = b; }); return { promise, done, fail }; };
const tick = () => new Promise((r) => setTimeout(r));

test("two phones changing the week at once both count", () => {
  const week = { ids: ["m1"], got: ["milk"], extras: ["Candles"], count: 5 };
  const a = { add: { got: ["eggs"] } }, b = { add: { got: ["bread"] }, drop: { got: ["milk"] } };
  assert.deepEqual(new Set(changeWeek(changeWeek(week, a), b).got), new Set(["eggs", "bread"]));
  assert.deepEqual(new Set(changeWeek(changeWeek(week, b), a).got), new Set(["eggs", "bread"]));
  assert.deepEqual(changeWeek(changeWeek(week, a), a).got, ["milk", "eggs"]); // sent twice, ticked once
  assert.deepEqual(week.got, ["milk"]);
  assert.deepEqual(changeWeek(week, { add: { extras: ["Candles"] } }).extras, ["Candles", "Candles"]); // typed in twice: two of them
  assert.deepEqual(changeWeek(week, { add: { extras: ["Candles"] }, again: true }).extras, ["Candles"]); // sent twice: still one
  assert.deepEqual(changeWeek(week, { set: { got: [], counts: { lunch: 3 } } }), { ids: ["m1"], got: [], extras: ["Candles"], count: 5, counts: { lunch: 3 } });
});

test("a bad change to the week does nothing", () => {
  const week = { got: ["milk"], counts: { dinner: 7 } };
  for (const bad of [undefined, {}, { set: null, add: 3 }, { add: { got: "eggs" } }, { add: { got: [1, null] } }, { set: { counts: { dinner: "x" }, other: [] } }])
    assert.deepEqual(changeWeek(week, bad), week);
});

test("the demo changes the week as the server does", () => {
  const store = createStore();
  assert.equal(store.handle("POST", "week", { add: { got: ["milk"] } }).code, 200);
  store.handle("POST", "week", { add: { got: ["eggs"] } });
  assert.deepEqual(store.handle("GET", "settings").body.find((s) => s.id === "meal-week").value.got, ["milk", "eggs"]);
});

test("a load that was on its way when you tapped something isn't shown", async () => {
  const reads = [], shown = [];
  const loader = createLoader(() => { const r = later(); reads.push(r); return r.promise; }, (x) => shown.push(x));
  const loading = loader.load();
  const saving = later(), saved = loader.save(() => saving.promise);
  reads[0].done("before the tap");
  await tick();
  assert.deepEqual(shown, []);
  saving.done("saved");
  assert.equal(await saved, "saved");
  await tick();
  reads[1].done("after the tap");
  await loading;
  assert.deepEqual(shown, ["after the tap"]);
});

test("changes during a load are picked up by one more, not one each", async () => {
  const reads = [], shown = [];
  const loader = createLoader(() => { const r = later(); reads.push(r); return r.promise; }, (x) => shown.push(x));
  const all = [loader.load(), loader.load(), loader.load()];
  reads[0].done(1);
  await tick();
  reads[1]?.done(2);
  await Promise.all(all);
  assert.equal(reads.length, 2);
  assert.equal(shown.at(-1), 2);
  const failing = loader.load();
  reads[2].fail(new Error("no signal"));
  await assert.rejects(failing);
  const next = loader.load(); // and it still works afterwards
  reads[3].done(4);
  await next;
  assert.equal(shown.at(-1), 4);
});

test("ticks with no signal are kept, and sent in order when it's back", async () => {
  let signal = false;
  const sent = [], said = [];
  const queue = createQueue({ retry: 5, onStuck: () => said.push("stuck"), onSent: () => said.push("sent"), onRefused: () => said.push("refused"),
    send: async (c) => { if (!signal) throw new TypeError("Failed to fetch"); if (c.what === "bad") throw Object.assign(new Error("no"), { status: 400 }); sent.push(c); } });
  for (const what of ["milk", "bad", "eggs"]) await queue.add({ what });
  assert.deepEqual(queue.waiting.map((c) => c.what), ["milk", "bad", "eggs"]);
  signal = true;
  await new Promise((r) => setTimeout(r, 40));
  assert.deepEqual(sent, [{ what: "milk", again: true }, { what: "eggs" }]);
  assert.deepEqual(queue.waiting, []);
  assert.deepEqual(said.slice(-2), ["refused", "sent"]);
});
