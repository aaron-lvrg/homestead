import { daysBetween, isoDate } from "./dates.js";

// Plain CSV with quotes; the delimiter (comma, semicolon or tab) is guessed from the header line.
export function parseCsv(text) {
  const src = text.replace(/^﻿/, "");
  const head = src.split(/\r?\n/, 1)[0];
  const delim = [",", ";", "\t"].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

// "1,234.56", "1.234,56", "-£12.00", "(12.00)", "12,5" -> number (NaN if it isn't one)
export function parseAmount(s) {
  let t = String(s ?? "").trim();
  const neg = /^\(.*\)$/.test(t) || /^-|-$|^−/.test(t.replace(/[^\d.,()−-]/g, ""));
  t = t.replace(/[^\d.,]/g, "");
  if (!t) return NaN;
  const lastDot = t.lastIndexOf("."), lastComma = t.lastIndexOf(",");
  if (lastComma > lastDot && t.length - lastComma <= 3) t = t.replace(/\./g, "").replace(",", "."); // decimal comma
  else t = t.replace(/,/g, "");
  const n = Number(t);
  return neg ? -n : n;
}

// "2026-01-31", "31/01/2026", "01/31/2026", "31.01.26", "31 Jan 2026", "Jan 31, 2026" -> "2026-01-31" (null if unknown, or not a real date).
// Day/month order: whichever the numbers prove, otherwise month-first only when `monthFirst` (US-style locales).
const real = (y, mo, d) => { const t = new Date(y, mo - 1, d, 12); return t.getMonth() === mo - 1 && t.getDate() === d ? isoDate(t) : null; };
export function parseDate(s, monthFirst = false) {
  const t = String(s ?? "").trim();
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return real(...m.slice(1).map(Number));
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) {
    let [, a, b, y] = m.map(Number);
    if (y < 100) y += 2000;
    const [d, mo] = a > 12 ? [a, b] : b > 12 ? [b, a] : monthFirst ? [b, a] : [a, b];
    return real(y, mo, d);
  }
  m = t.match(/^(\d{1,2})[ -]([A-Za-z]{3})[a-z]*[ -](\d{2,4})/) ?? t.match(/^([A-Za-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})/)?.map((x, i, all) => [x, all[2], all[1], x][i]);
  if (m) {
    const mo = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(m[2].toLowerCase()) + 1;
    const y = Number(m[3]) < 100 ? Number(m[3]) + 2000 : Number(m[3]);
    return mo ? real(y, mo, Number(m[1])) : null;
  }
  return null;
}

// Bank export -> money going out: [{ date, note, amount }] with amount > 0.
// Finds the columns by their header names. One signed "Amount" column: whichever sign most rows have is
// treated as spending (most banks show spends as negative, some card exports as positive).
// Separate "Paid out"/"Debit" columns are taken as they are. Throws a readable message if it can't tell.
export function parseBankCsv(text, monthFirst = false) {
  const [header, ...rows] = parseCsv(text);
  if (!header || !rows.length) throw new Error("That file has no rows");
  const h = header.map((x) => x.trim().toLowerCase());
  const col = (re) => h.findIndex((x) => re.test(x));
  const date = col(/date|datum|fecha|^data/);
  const note = [col(/^(description|name|payee|merchant|narrative|details|memo)/), col(/description|payee|merchant|name|reference|details|memo|text|beschreibung|verwendungszweck|libell|concepto|omschrijving|beskrivning/)].find((i) => i >= 0);
  const out = col(/paid out|money out|debit|withdrawal|spent|outgoing/);
  const amount = col(/^amount|amount$|^value$|betrag|montant|importe|bedrag|belopp/);
  if (date < 0 || (out < 0 && amount < 0)) throw new Error("Couldn't find the date and amount columns. The first row should be headings like Date, Description, Amount");
  const parsed = rows.map((r) => ({ date: parseDate(r[date], monthFirst), note: (r[note] ?? "").trim().replace(/\s+/g, " "),
    value: out >= 0 ? parseAmount(r[out]) : parseAmount(r[amount]) })).filter((r) => r.date && Number.isFinite(r.value) && r.value !== 0);
  let sign = 1;
  if (out < 0) sign = parsed.filter((r) => r.value < 0).length >= parsed.filter((r) => r.value > 0).length ? -1 : 1;
  else sign = parsed.some((r) => r.value > 0) ? 1 : -1; // a "paid out" column may show -12.00 or 12.00
  return parsed.filter((r) => r.value * sign > 0).map((r) => ({ date: r.date, note: r.note, amount: Math.round(Math.abs(r.value) * 100) / 100 }));
}

// A shop and the bank rarely agree on the name, and the bank can be a few days behind, so go by the amount.
export const sameShop = (a, b) => Math.round(a.amount * 100) === Math.round(b.amount * 100) && Math.abs(daysBetween(a.date, b.date)) <= 3;

// Marks the bank's spends that are already logged. A food shop only covers one of them.
export function markLogged(rows, spends) {
  const logged = new Set(spends.map((x) => `${x.date}|${Number(x.amount)}|${x.note}`));
  const shops = spends.filter((x) => x.shop);
  return rows.map((r) => {
    if (logged.has(`${r.date}|${r.amount}|${r.note}`)) return { ...r, dupe: "already logged" };
    const i = shops.findIndex((s) => sameShop(s, r));
    if (i < 0) return { ...r, dupe: null };
    shops.splice(i, 1);
    return { ...r, dupe: "already in as a food shop" };
  });
}
