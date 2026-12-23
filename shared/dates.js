import { REGION } from "./format.js";

export const pad = (n) => String(n).padStart(2, "0");
export const isoDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const lastDayOfMonth = (key) => { const [y, m] = key.split("-").map(Number); return isoDate(new Date(y, m, 0)); };
export const shiftDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return isoDate(d); };
export const weekday = (iso) => new Date(iso + "T12:00:00").getDay();

export function addMonths(key, n) {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
export const monthLabel = (key, short = false) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(REGION.locale, { month: short ? "short" : "long", year: "numeric" });
};
export const dateLabel = (iso) =>
  iso ? new Date(iso + "T12:00:00").toLocaleDateString(REGION.locale, { day: "numeric", month: "short", year: "numeric" }) : "";
// no year, for lists that only cover a few months
export const shortDay = (iso) => new Date(iso + "T12:00:00").toLocaleDateString(REGION.locale, { day: "numeric", month: "short" });
export const daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 864e5);

// The weekly check-in day (0 = Sunday … 6 = Saturday, Friday by default). Set from the reminders setting, like setPayday.
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
let CHECKIN_DAY = 5;
export const setCheckinDay = (d) => { CHECKIN_DAY = d == null || !(Number(d) >= 0 && Number(d) <= 6) ? 5 : Number(d); };
export const checkinDayName = () => DAYS[CHECKIN_DAY];

// Most recent check-in day on or before today: the start of the current check-in week.
export function checkinWeekStart(today = isoDate(), day = CHECKIN_DAY) {
  const d = new Date(today + "T12:00:00");
  d.setDate(d.getDate() - ((d.getDay() - day + 7) % 7));
  return isoDate(d);
}

// Routine: baseline items are ticked once a day, desirables count ticks across the week (Mon–Sun) towards a target.
export const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return isoDate(d); };
export const weekStart = (iso) => addDays(iso, -((new Date(iso + "T12:00:00").getDay() + 6) % 7)); // Monday
