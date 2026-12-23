import { addDays, isoDate, weekStart } from "./dates.js";

// ticks for one person, as a Set of "itemId|date"
export const tickSet = (ticks, owner) => new Set(ticks.filter((t) => t.owner === owner).map((t) => `${t.item_id}|${t.date}`));
// How many times a weekly item was done in the week containing `iso`. Auto items: the check-in counts once.
export function weekCount(item, set, iso, checkinLast = "") {
  const start = weekStart(iso);
  if (item.auto === "checkin" && checkinLast >= start && checkinLast <= addDays(start, 6)) return 1;
  let n = 0;
  for (let i = 0; i < 7; i++) if (set.has(`${item.id}|${addDays(start, i)}`)) n++;
  return n;
}
// Share of the daily items done on a day (0–1), or null when there are none.
export function dayScore(daily, set, iso) {
  if (!daily.length) return null;
  return daily.filter((i) => set.has(`${i.id}|${iso}`)).length / daily.length;
}
// Days in a row with at least one thing ticked: showing up counts, a full day isn't needed ("Full days" counts those).
// Today joins once something's ticked, so an untouched today doesn't break a streak that ran up to yesterday:
// { days, today: whether today is part of it }.
const showedUp = (daily, set, d) => dayScore(daily, set, d) > 0;
export function streak(daily, set, today = isoDate()) {
  if (!daily.length) return { days: 0, today: false };
  const done = showedUp(daily, set, today);
  let days = 0;
  for (let d = done ? today : addDays(today, -1); showedUp(daily, set, d) && days < 3660; d = addDays(d, -1)) days++;
  return { days, today: done };
}

// Longest run of days in a row with the whole baseline ticked, between two dates (inclusive).
export function longestStreak(daily, set, from, to) {
  if (!daily.length) return 0;
  let best = 0, run = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    run = showedUp(daily, set, d) ? run + 1 : 0;
    if (run > best) best = run;
  }
  return best;
}
