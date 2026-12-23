import assert from "node:assert/strict";
import { test } from "node:test";
import { currencySymbol, money, money0, setRegion } from "../shared/format.js";
import { paydayFor } from "../shared/paydays.js";

test("region: currency and UK-only rules", () => {
  assert.equal(money(1234.5), "£1,234.50"); // default stays GBP for existing installs
  setRegion({ currency: "EUR", locale: "de-DE", uk: false });
  assert.match(money0(1234), /^1\.234\s€$/);
  assert.equal(currencySymbol(), "€");
  setRegion({ currency: "nope!" }); // bad codes are ignored
  assert.equal(currencySymbol(), "€");
  // without UK bank holidays, the last working day of Aug 2026 is Mon 31st (a UK bank holiday)
  assert.equal(paydayFor({ type: "last-working" }, "2026-08"), "2026-08-31");
  setRegion(null);
  assert.equal(paydayFor({ type: "last-working" }, "2026-08"), "2026-08-28");
  assert.equal(money(5), "£5.00");
});
