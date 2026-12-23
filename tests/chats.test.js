import assert from "node:assert/strict";
import test from "node:test";
import { chatTitle, dayAbove, MAX_CHATS, readChats, toSave, withChat, writeChats } from "../src/features/ask/chats.js";

const turn = (o = {}) => ({ id: 1, question: "How much?", answer: "£5", lookups: [], error: null, busy: false, at: 1, ...o });
const store = (room = Infinity) => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, removeItem: (k) => m.delete(k), setItem: (k, v) => { if (v.length > room) throw new Error("full"); m.set(k, v); } }; };

test("keeps the newest chats, one of each", () => {
  let all = [];
  for (let i = 1; i <= MAX_CHATS + 5; i++) all = withChat(all, toSave(`c${i}`, [turn()], i));
  assert.deepEqual([all.length, all[0].id, all.at(-1).id], [MAX_CHATS, "c25", "c6"]);
  all = withChat(all, toSave("c10", [turn(), turn({ question: "And now?" })], 99));
  assert.deepEqual([all.length, all[0].id, all[0].turns.length, chatTitle(all[0])], [MAX_CHATS, "c10", 2, "How much?"]);
});

test("an answer cut off part way comes back as interrupted", () => {
  const s = store();
  for (const how of [{ busy: true }, { dropped: true, error: "The connection dropped" }]) {
    writeChats([toSave("a", [turn({ ...how, answer: "You ha" })], 5)], s);
    assert.deepEqual(readChats(s)[0].turns[0], { question: "How much?", answer: "", lookups: [], at: 1, error: "This answer was interrupted" });
  }
});

test("a full or broken store doesn't break the page", () => {
  const two = [toSave("new", [turn()], 2), toSave("old", [turn()], 1)];
  const s = store(JSON.stringify(two).length - 1);
  assert.deepEqual(writeChats(two, s).map((c) => c.id), ["new"]);
  assert.deepEqual(readChats(s).map((c) => c.id), ["new"]);
  for (const bad of ["{", "5", "[null,{\"id\":\"x\",\"at\":1,\"turns\":[]},{\"id\":\"y\",\"at\":1,\"turns\":[{}]}]"]) assert.deepEqual(readChats({ getItem: () => bad }), []);
  assert.deepEqual(readChats({ getItem: () => { throw new Error("blocked"); } }), []);
});

test("days show only where they change", () => {
  const at = (d) => new Date(`${d}T12:00:00`).getTime(), turns = ["2026-12-20", "2026-12-20", "2026-12-23"].map((d) => turn({ at: at(d) }));
  assert.deepEqual(turns.map((_, i) => dayAbove(turns, i, "2026-12-23")), ["2026-12-20", null, "2026-12-23"]);
  assert.equal(dayAbove([turn({ at: at("2026-12-23") })], 0, "2026-12-23"), null);
});
