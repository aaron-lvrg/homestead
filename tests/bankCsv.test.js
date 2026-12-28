import assert from "node:assert/strict";
import { test } from "node:test";
import { markLogged, parseAmount, parseBankCsv, parseCsv, parseDate } from "../shared/bankCsv.js";

test("bank CSV import", () => {
  assert.deepEqual(parseCsv('a,b\n"x, y","say ""hi"""\r\n\n1,2'), [["a", "b"], ["x, y", 'say "hi"'], ["1", "2"]]);
  assert.equal(parseAmount("-£1,234.56"), -1234.56);
  assert.equal(parseAmount("1.234,56"), 1234.56);
  assert.equal(parseAmount("(12.00)"), -12);
  assert.ok(Number.isNaN(parseAmount("")));
  assert.equal(parseDate("31/01/2026"), "2026-01-31");
  assert.equal(parseDate("Jan 31, 2026"), "2026-01-31");
  for (const bad of ["31/02/2026", "2026-13-01", "32 Jan 2026", "Foo 1, 2026"]) assert.equal(parseDate(bad), null);
  assert.equal(parseDate("02/03/2026"), "2026-03-02");
  assert.equal(parseDate("02/03/2026", true), "2026-02-03");
  assert.equal(parseDate("2026-01-05T10:00"), "2026-01-05");
  assert.equal(parseDate("5 Jan 26"), "2026-01-05");
  // signed amount column, spends negative (Monzo/Starling style); the salary is ignored
  const signed = "Date,Name,Amount\n01/11/2026,Tesco,-23.40\n02/11/2026,Salary,2000.00\n03/11/2026,\"Cafe, Main St\",-3.10";
  assert.deepEqual(parseBankCsv(signed), [
    { date: "2026-11-01", note: "Tesco", amount: 23.4 }, { date: "2026-11-03", note: "Cafe, Main St", amount: 3.1 }]);
  // separate paid out / paid in columns, semicolons and decimal commas
  const split = "Datum;Beschreibung;Paid out;Paid in\n2026-11-04;Rewe;12,50;\n2026-11-05;Refund;;5,00";
  assert.deepEqual(parseBankCsv(split), [{ date: "2026-11-04", note: "Rewe", amount: 12.5 }]);
  assert.throws(() => parseBankCsv("foo,bar\n1,2"), /date and amount/);
});

test("a food shop isn't imported again from the bank", () => {
  const spends = [{ date: "2026-12-10", amount: 84.2, note: "Aldi", shop: { items: [] } }, { date: "2026-12-10", amount: 5, note: "Coffee" }];
  const row = (date, amount, note) => ({ date, amount, note });
  const dupes = markLogged([row("2026-12-12", 84.2, "ALDI STORES 0042"), row("2026-12-11", 84.2, "OTHER SHOP"), row("2026-12-10", 5, "Coffee"), row("2026-12-11", 5, "PRET"), row("2026-12-20", 84.2, "ALDI")], spends);
  assert.deepEqual(dupes.map((r) => Boolean(r.dupe)), [true, false, true, false, false]);
});
