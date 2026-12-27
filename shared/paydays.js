import { addMonths, daysBetween, isoDate, lastDayOfMonth, shiftDays, weekday } from "./dates.js";
import { REGION } from "./format.js";

// Paydays are per person: { a: rule, b: rule }, rule = { type: "day", day, weekend } | { type: "last-working" } | { type: "last-friday" }.
// The budget month starts on whichever payday comes first. No rules = calendar months.
export const DEFAULT_DAY = 25; // "a set date" before anyone has typed one
// held at module level (DataProvider and the server set it from settings) instead of threading it through every call
let RULES = [];
export function setPayday(p) {
  const list = p?.type || p?.day ? [p.type ? p : { type: "day", ...p }] : [p?.a, p?.b];
  RULES = list.filter((r) => r && r.type && r.type !== "none" && !(r.type === "day" && Number(r.day) === 1 && !r.weekend));
}

// Easter Sunday (the usual Gregorian sum)
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - d - g + 15) % 30, l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return isoDate(new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1, 12));
}

// England & Wales bank holidays: New Year, Easter, first and last Monday of May, last of August, Christmas. One-off ones aren't known.
function isBankHoliday(iso) {
  if (!REGION.uk) return false; // only England & Wales known; elsewhere "last working day" just skips weekends
  const md = iso.slice(5);
  if (md === "12-25" || md === "12-26") return true;
  const sunday = easter(Number(iso.slice(0, 4)));
  if (iso === shiftDays(sunday, -2) || iso === shiftDays(sunday, 1)) return true;
  if (weekday(iso) === 1 && md >= "05-01" && md <= "05-07") return true;
  // New Year's Day on a weekend moves to the Monday
  if (md === "01-01" || (weekday(iso) === 1 && (md === "01-02" || md === "01-03"))) return true;
  if ((md.startsWith("05-") || md.startsWith("08-")) && weekday(iso) === 1 && shiftDays(iso, 7).slice(5, 7) !== md.slice(0, 2)) return true;
  // Boxing Day / Christmas falling on a weekend move to the following Monday/Tuesday
  if (md === "12-27" || md === "12-28") { const xmas = `${iso.slice(0, 4)}-12-25`; return weekday(xmas) === 6 || weekday(xmas) === 0 || weekday(`${iso.slice(0, 4)}-12-26`) === 6; }
  return false;
}
const isWorkingDay = (iso) => weekday(iso) !== 0 && weekday(iso) !== 6 && !isBankHoliday(iso);

function ruleDate(rule, ym) {
  if (rule.type === "last-working") { let d = lastDayOfMonth(ym); while (!isWorkingDay(d)) d = shiftDays(d, -1); return d; }
  if (rule.type === "last-friday") { let d = lastDayOfMonth(ym); while (weekday(d) !== 5) d = shiftDays(d, -1); while (!isWorkingDay(d)) d = shiftDays(d, -1); return d; } // Christmas Day or Good Friday: paid the day before
  const [y, m] = ym.split("-").map(Number);
  let d = isoDate(new Date(y, m - 1, Math.min(28, Math.max(1, Math.round(Number(rule.day)) || DEFAULT_DAY)), 12));
  if (rule.weekend) while (!isWorkingDay(d)) d = shiftDays(d, -1);
  return d;
}
// The first payday that lands in calendar month `ym` (can be the end of the previous month if moved back for a weekend).
const paydayIn = (ym) => RULES.map((r) => ruleDate(r, ym)).sort()[0];
// Whether pay is for the month after. Goes by the day in the settings, because being paid early for a weekend can move the 15th to the 13th.
const paidForNext = () => Math.min(...RULES.map((r) => (r.type === "day" ? Number(r.day) || DEFAULT_DAY : 31))) >= 15;

// Budget month `key` runs from a payday to the day before the next one. A payday on the 15th or later
// funds the *next* month, e.g. paid 25 Oct -> that money is "November" (25 Oct - 24 Nov).
export function periodRange(key) {
  if (!RULES.length) return { start: `${key}-01`, end: lastDayOfMonth(key) };
  const first = paidForNext() ? addMonths(key, -1) : key;
  return { start: paydayIn(first), end: shiftDays(paydayIn(addMonths(first, 1)), -1) };
}
export const inPeriod = (iso, key) => { const r = periodRange(key); return iso >= r.start && iso <= r.end; };
export function periodKeyFor(iso) {
  const k = iso.slice(0, 7);
  return [k, addMonths(k, 1), addMonths(k, -1)].find((c) => inPeriod(iso, c)) ?? k;
}
export const isCalendarMonths = () => RULES.length === 0;
export const paydayFor = (rule, ym) => ruleDate(rule, ym);
// One person's payday inside budget month `key`, from the payday setting. The first day of the month if they haven't set one.
export function paydayInPeriod(rules, who, key) {
  const { start, end } = periodRange(key);
  const rule = rules?.type || rules?.day ? (who === "a" ? { type: "day", ...rules } : null) : rules?.[who];
  if (!rule || rule.type === "none") return start;
  return [addMonths(key, -1), key, addMonths(key, 1)].map((m) => ruleDate(rule, m)).find((d) => d >= start && d <= end) ?? start;
}
export const periodLabel = (key) => {
  const { start, end } = periodRange(key);
  const f = (iso) => new Date(iso + "T12:00:00").toLocaleDateString(REGION.locale, { day: "numeric", month: "short" });
  return `${f(start)} – ${f(end)}`;
};
export const monthKey = (d = new Date()) => periodKeyFor(isoDate(d));

// Weeks of spending left in the month from `today` (today counts). Past months 0, future months the whole month.
export function weeksLeft(key, today = isoDate()) {
  const { start, end } = periodRange(key);
  if (today > end) return 0;
  const from = today < start ? start : today;
  return Math.max(1, Math.ceil((daysBetween(from, end) + 1) / 7));
}
