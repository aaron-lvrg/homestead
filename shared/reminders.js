import { nextDue } from "./bills.js";
import { addDays, isoDate, monthLabel } from "./dates.js";
import { money, money0 } from "./format.js";
import { streak } from "./routine.js";

const price = (n) => (Number.isInteger(Number(n)) ? money0(n) : money(n));
// "Water, 6k steps and Cook" (at most three names, then "and 2 more")
const listOf = (names) => (names.length <= 3 ? names.join(", ").replace(/, ([^,]*)$/, " and $1")
  : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`);
// The evening routine nudge for one person: null when everything's ticked. Mentions a streak worth keeping.
export function routineNudge(name, daily, set, today = isoDate()) {
  const left = daily.filter((i) => !set.has(`${i.id}|${today}`));
  if (!left.length) return null;
  const hi = name ? `${name}, ` : "";
  const { days, today: kept } = streak(daily, set, today);
  const what = listOf(left.map((i) => i.name.toLowerCase().replace(/^./, (c) => c.toUpperCase())));
  if (days >= 2 && !kept) return { title: `Keep your ${days}-day streak going`, body: `${hi}tick any one of ${what} to keep it.` };
  if (left.length === daily.length) return { title: "🌙 Quick routine check", body: `${hi}nothing ticked yet today. A couple of minutes now and you're sorted.` };
  if (left.length === 1) return { title: "🌙 One more for today", body: `${hi}just ${what} left. Nearly there!` };
  return { title: "🌙 Nearly there", body: `${hi}${what} still to tick off today.` };
}

// The reminders setting holds each person's own choices under "a" and "b". Before that there was one choice for the house
// (still on the setting itself), which counts for whoever hasn't chosen. To-dos and bills start off, so an update adds no noise.
const REMINDERS = { checkin: true, payday: true, routine: true, todos: false, bills: false, backup: true };
export const wantsReminder = (cfg, owner, kind) => cfg?.[owner]?.[kind] ?? cfg?.[kind] ?? REMINDERS[kind];

// One person's payday message: what they still have to move, the same as Today's to-dos say.
// groups: from jointPlan. pots: from pendingTopups. A private pot isn't named, because it may be a surprise. planned: is there a budget yet?
export function paydayNote({ who, key, groups = [], pots = [], planned = true }) {
  const title = "🎉 Payday!", month = monthLabel(key);
  if (!planned) return { title, body: `${month} doesn't have a budget yet. Set it up, then move your money.`, path: "/budget" };
  const joint = groups.filter((g) => g[who] > 0 && !g.moved[who]).map((g) => {
    const parts = g.parts.filter((p) => p[who] > 0).map((p) => `${price(p[who])} for ${p.name}`);
    const and = parts.some((p) => p.includes(" and ")) ? " plus " : " and "; // "bills and everything else plus Food"
    return `${parts.length ? parts.join(and) : price(g[who])} into ${g.name}`;
  });
  const saving = pots.map((p) => (p.secret || p.private ? "money into a private pot" : `${price(p.left)} into ${p.name || "a pot"}`));
  const all = [joint, saving].filter((x) => x.length).map(listOf).join(", and ");
  return { title, path: "/", body: all ? `Move ${all}.` : `You've already moved everything for ${month}. Nothing to do.` };
}

// The one morning message: to-dos due today or overdue, and bills due tomorrow that aren't ticked off. Null if there are none.
// owner: a person gets their own things and joint ones; "joint" gets only joint ones (for ntfy, which others may be able to read).
export function morningNote({ owner, todos = [], bills = [], payments = [], today = isoDate(), amounts = true }) {
  const mine = (r) => r.owner === owner || r.owner === "joint";
  const open = todos.filter((t) => mine(t) && t.status !== "done" && t.due && t.due <= today).sort((x, y) => x.due.localeCompare(y.due));
  const tomorrow = addDays(today, 1);
  const due = bills.filter((b) => mine(b) && b.active && nextDue(b, tomorrow) === tomorrow
    && !payments.some((p) => p.bill_id === b.id && p.due_date === tomorrow));
  if (!open.length && !due.length) return null;
  const part = (label, names) => (names.length ? `${label}: ${listOf(names)}.` : "");
  const body = [
    part("Due today", open.filter((t) => t.due === today).map((t) => t.title)),
    part("Overdue", open.filter((t) => t.due < today).map((t) => t.title)),
    part("Tomorrow", due.map((b) => (amounts ? `${b.name} ${price(b.amount)}` : b.name))),
  ].filter(Boolean).join(" ");
  if (!due.length) return { title: open.length === 1 ? "A to-do for today" : `${open.length} to-dos for today`, body, path: "/todos" };
  if (!open.length) return { title: due.length === 1 ? "A bill is due tomorrow" : `${due.length} bills are due tomorrow`, body, path: "/bills" };
  return { title: "To-dos and bills", body, path: "/" };
}
