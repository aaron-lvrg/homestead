import { planPots } from "../shared/budget.js";
import { addDays, isoDate, monthLabel } from "../shared/dates.js";
import { region, setRegion } from "../shared/format.js";
import { monthKey, paydayInPeriod, periodRange, setPayday } from "../shared/paydays.js";
import { pendingTopups } from "../shared/pots.js";
import { morningNote, paydayNote, routineNudge, wantsReminder } from "../shared/reminders.js";
import { tickSet } from "../shared/routine.js";
import { jointPlan } from "../shared/split.js";
import { backupProblem } from "../shared/status.js";
import { db, getSetting, putSetting } from "./db.js";
import { ntfy, push, subsFor } from "./notify.js";

// What one person still has to move for budget month `key`, worked out the same way as Today
async function paydayMessage(who, key, today) {
  const names = ["budget_months", "budget_lines", "bills", "bill_payments", "pots", "pot_entries", "settings"];
  const data = Object.fromEntries(await Promise.all(names.map(async (t) => [t, (await db.query(`SELECT * FROM ${t}`)).rows])));
  const setting = (id, fallback) => data.settings.find((s) => s.id === id)?.value ?? fallback;
  return paydayNote({ who, key, planned: data.budget_months.some((m) => m.id === key),
    groups: jointPlan(data, setting, key).groups, pots: pendingTopups(data.pot_entries, planPots(data, key), { who, key, today }) });
}

// Runs every few minutes. "reminders-sent" remembers what already went out, for each person and for ntfy, so nothing is sent twice.
// If one of them can't be sent it's tried again next time, without repeating the others.
export async function checkReminders(now = new Date()) {
  const cfg = { checkinDay: 5, ...(await getSetting("reminders", {})) };
  const at = { checkin: cfg.time || "18:00", routine: cfg.routineTime || "21:00", morning: cfg.morningTime || "08:00" };
  const paydays = await getSetting("payday", { day: 1 });
  setPayday(paydays);
  setRegion(await getSetting("region", null));
  const sent = await getSetting("reminders-sent", {});
  const today = isoDate(now), time = now.toTimeString().slice(0, 5), key = monthKey(now);
  const once = async (id, mark, run) => {
    if (sent[id] === mark) return;
    try { await run(); } catch (e) { return console.error("reminders:", e.message); }
    sent[id] = mark;
    await putSetting("reminders-sent", sent);
  };
  const people = (kind) => ["a", "b"].filter((o) => wantsReminder(cfg, o, kind));
  const tell = async (kind, mark, title, body, path) => { // the same message for everyone who wants this kind
    if (sent[kind] === mark) return; // sent before each person had their own mark
    for (const o of people(kind)) await once(`${kind}-${o}`, mark, async () => push(await subsFor(o), title, body, path));
    if (cfg.url && people(kind).length) await once(`${kind}-ntfy`, mark, () => ntfy(cfg, title, body, path));
  };

  // Check-in day: only if it hasn't been done in the last 6 days
  if (now.getDay() === Number(cfg.checkinDay) && time >= at.checkin && ((await getSetting("checkin-last", "")) || "") < addDays(today, -6))
    await tell("checkin", today, `${region().uk ? "💷" : "💰"} Money check-in time`, "Grab a cuppa and run through this week's spending together. Ten minutes and you're done.", "/checkin");

  if (time >= at.morning) {
    // Payday: each person on their own, with what they need to move. ntfy may be shared, so it's told once a month, without amounts
    for (const o of people("payday")) if (paydayInPeriod(paydays, o, key) === today) await once(`payday-${o}`, today, async () => {
      const m = await paydayMessage(o, key, today);
      await push(await subsFor(o), m.title, m.body, m.path);
    });
    if (cfg.url && people("payday").length && periodRange(key).start === today) await once("payday-ntfy", key, () =>
      ntfy(cfg, "🎉 Payday!", `${monthLabel(key)} starts today. Set up the budget, then move money into the joint account and pots.`, "/budget"));

    // To-dos and bills, as one message each. Marked as done even with nothing to say, so something added at noon doesn't set it off
    const [todos, bills, payments] = (await Promise.all(["todos", "bills", "bill_payments"].map((t) => db.query(`SELECT * FROM ${t} ORDER BY created_at`)))).map((r) => r.rows);
    const note = (owner, who, amounts) => morningNote({ owner, today, amounts, payments, todos: who("todos") ? todos : [], bills: who("bills") ? bills : [] });
    for (const o of ["a", "b"]) await once(`morning-${o}`, today, async () => {
      const m = note(o, (kind) => wantsReminder(cfg, o, kind), true);
      if (m) await push(await subsFor(o), m.title, m.body, m.path);
    });
    if (cfg.url) await once("morning-ntfy", today, async () => {
      const m = note("joint", (kind) => people(kind).length > 0, false); // a shared topic: joint things only, and no amounts
      if (m) await ntfy(cfg, m.title, m.body, m.path);
    });

    // Backups: once when they stop working, then weekly until they're back
    const problem = backupProblem(await getSetting("backup-status", null), now);
    const last = sent["backup-since"];
    if (!problem && last) { delete sent["backup-since"]; await putSetting("reminders-sent", sent); }
    if (problem) {
      const mark = last && today < addDays(last, 7) ? last : today;
      if (mark !== last) { sent["backup-since"] = mark; await putSetting("reminders-sent", sent); }
      await tell("backup", mark, "Backups need a look", `${problem}. Settings shows what went wrong.`, "/settings?tab=data");
    }
  }

  // Nightly: each person whose baseline isn't all ticked gets a nudge on their own phone
  if (time >= at.routine && people("routine").length) {
    const names = await getSetting("people", {});
    const { rows: daily } = await db.query("SELECT id, name FROM routine_items WHERE active AND per = 'day' ORDER BY sort");
    if (daily.length) for (const o of people("routine")) await once(`routine-${o}`, today, async () => {
      const { rows: ticks } = await db.query( // enough history to count a long streak
        "SELECT item_id, owner, to_char(date, 'YYYY-MM-DD') AS date FROM routine_ticks WHERE owner = $1 AND date > $2::date - 400", [o, today]);
      const msg = routineNudge(names[o], daily, tickSet(ticks, o), today);
      if (msg) await push(await subsFor(o), msg.title, msg.body, "/");
    });
  }
}
