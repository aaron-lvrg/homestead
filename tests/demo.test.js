import assert from "node:assert/strict";
import { test } from "node:test";
import { createLogin } from "../src/demo/login.js";
import { createStore } from "../src/demo/store.js";
import { TABLES } from "../src/demo/tables.js";
import { seedDemo } from "../src/features/welcome/demo.js";

const open = (options) => {
  const store = createStore(options);
  const api = (method, path, body) => { const r = store.handle(method, path, body); if (r.code >= 400) throw new Error(r.body.error); return r.body; };
  return { store, api };
};

test("the demo's tables come from the server's schema", () => {
  assert.deepEqual(Object.keys(TABLES).length, 18);
  assert.ok(!TABLES.api_keys && !TABLES.push_subs);
  assert.deepEqual(TABLES.budget_lines.columns.pot_id.ref, { table: "pots", cascade: false });
  assert.deepEqual(TABLES.bill_payments.unique, [["bill_id", "due_date"]]);
  const { api } = open();
  assert.equal(api("GET", "routine_items").length, 4);
  api("POST", "budget_months", { id: "2027-01" });
  const { id, created_at, ...line } = api("POST", "budget_lines", { month: "2027-01", grp: "needs", planned: "12.50" });
  assert.deepEqual(line, { month: "2027-01", grp: "needs", name: "", owner: "joint", planned: 12.5, actual: null, weekly: false, sort: 0, pot_id: null, paid_from: "", separate: false, leftover: null });
});

test("the demo's sign-in, only when it's been given an email and password", () => {
  const kept = new Map(), storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
  const open = createLogin({}, storage);
  assert.equal(open("GET", "auth-config").body.enabled, false);
  assert.equal(open("GET", "pots"), null);
  const login = createLogin({ email: "demo@example.com", password: "Tea and toast" }, storage);
  const session = (l = login) => l("GET", "auth/get-session").body;
  const signIn = (email, password) => login("POST", "auth/sign-in/email", { email, password }).code;
  assert.equal(login("GET", "auth-config").body.enabled, true);
  assert.equal(session(), null);
  assert.deepEqual([signIn("demo@example.com", "tea and toast"), signIn("x@example.com", "Tea and toast"), signIn()], [401, 401, 401]);
  assert.equal(session(), null);
  assert.equal(signIn(" Demo@Example.com ", "Tea and toast"), 200);
  assert.ok(session());
  assert.equal(session(createLogin({ email: "demo@example.com", password: "changed" }, storage)), null, "a new password asks again");
});

test("the demo refuses what the server would, and deletes what hangs off a row", () => {
  const { store, api } = open();
  const pot = api("POST", "pots", { name: "Holiday", opening: 50, private: true, password: "secret1" });
  assert.equal(pot.private, false);
  assert.deepEqual(api("GET", "pot_entries").map((e) => [e.amount, e.note]), [[50, "Starting balance"]]);
  const goal = api("POST", "goals", { name: "Sun", pot_id: pot.id });
  assert.equal(store.handle("POST", "pot_entries", { pot_id: "nope", amount: 1 }).code, 400);
  assert.equal(store.handle("POST", "bills", { frequency: "sometimes" }).code, 400);
  assert.equal(store.handle("PATCH", "pots/nope", { name: "x" }).code, 404);
  assert.equal(store.handle("POST", "ask", {}).code, 404);
  assert.equal(store.handle("DELETE", `pots/${pot.id}`).code, 204);
  assert.deepEqual([api("GET", "pot_entries").length, api("GET", "goals").find((g) => g.id === goal.id).pot_id], [0, null]);
  const bill = api("POST", "bills", { name: "Water", amount: 30 });
  api("POST", "bill_payments", { bill_id: bill.id, due_date: "2027-01-05" });
  assert.equal(store.handle("POST", "bill_payments", { bill_id: bill.id, due_date: "2027-01-05" }).code, 400); // already ticked
});

test("a bill pays off a loan in the demo as it does on the server", () => {
  const { store, api } = open();
  const loan = api("POST", "accounts", { name: "Loan", type: "debt", apr: 0 });
  api("POST", "account_balances", { account_id: loan.id, balance: 1000, date: "2027-01-01" });
  const bill = api("POST", "bills", { name: "Loan", amount: 100, debt_id: loan.id });
  const owed = () => api("GET", "account_balances").sort((a, b) => a.date.localeCompare(b.date)).map((b) => b.balance);
  const feb = api("POST", "bill_payments", { bill_id: bill.id, due_date: "2027-02-01" });
  api("POST", "bill_payments", { bill_id: bill.id, due_date: "2027-03-01" });
  assert.deepEqual(owed(), [1000, 900, 800]);
  api("PATCH", `bill_payments/${feb.id}`, { amount: 250 });
  assert.deepEqual(owed(), [1000, 750, 650]);
  api("PATCH", `bill_payments/${feb.id}`, { status: "missed" });
  assert.deepEqual(owed(), [1000, 900]);
  api("DELETE", `bill_payments/${api("GET", "bill_payments").at(-1).id}`);
  assert.deepEqual(owed(), [1000]);
  assert.equal(store.handle("PATCH", `accounts/${loan.id}`, { type: "savings" }).code, 400); // a bill pays it off
});

test("the sample data fills the demo and is still there next time", async () => {
  let changes = 0;
  const { store, api } = open({ onChange: () => changes++ });
  await seedDemo(async (...a) => api(...a));
  assert.ok(changes > 500 && api("GET", "budget_months").length === 12 && api("GET", "meals").length > 10);
  const kept = JSON.stringify(store.tables());
  assert.ok(kept.length < 2e6, `${kept.length} characters`); // browsers keep about 5 million
  const saved = JSON.parse(kept);
  for (const l of saved.budget_lines) delete l.separate; // as saved before the column existed
  const again = open({ saved });
  assert.equal(again.api("GET", "budget_lines")[0].separate, false);
  assert.deepEqual(again.api("GET", "spends"), api("GET", "spends"));
});
