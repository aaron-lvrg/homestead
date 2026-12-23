// Chats with the assistant, kept in this browser only: not on the server, not in backups, and not on your other devices.
// The tab remembers which one is open, so a refresh carries on and a new tab starts afresh.
import { isoDate } from "../../../shared/dates.js";

export const MAX_CHATS = 20;
const KEY = "ask-chats", OPEN = "ask-chat";

// What's worth keeping of one question. Cut off part way means it can be asked again. A refresh looks just like a lost connection from here.
const keep = ({ question, answer, lookups, error, stopped, note, busy, dropped, at }) =>
  ({ question, answer: busy || dropped ? "" : answer, lookups, at, ...(stopped && { stopped }), ...(note && { note }), ...(busy || dropped ? { error: "This answer was interrupted" } : error && { error }) });

export const toSave = (id, turns, now = Date.now()) => ({ id, at: now, turns: turns.map(keep) });
// Newest first, one of each, and only so many
export const withChat = (chats, chat) => [chat, ...chats.filter((c) => c.id !== chat.id)].sort((a, b) => b.at - a.at).slice(0, MAX_CHATS);
export const chatTitle = (chat) => chat.turns[0].question.replace(/\s+/g, " ").trim();
// Which day to print above a question: only where the day changes, and never for a chat that's all today
export const dayAbove = (turns, i, today = isoDate()) => {
  const day = (t) => isoDate(new Date(t.at)), before = i ? day(turns[i - 1]) : today;
  return day(turns[i]) === before ? null : day(turns[i]);
};

export function readChats(store = localStorage) {
  try {
    const all = JSON.parse(store.getItem(KEY) || "[]");
    return Array.isArray(all) ? all.filter((c) => c?.id && c.at && Array.isArray(c.turns) && c.turns.length && c.turns.every((t) => typeof t?.question === "string" && typeof t.answer === "string" && Array.isArray(t.lookups) && t.at)) : [];
  } catch { return []; } // private mode, or someone's been editing it
}
// Full up? Let the oldest go until it fits
export function writeChats(chats, store = localStorage) {
  for (let n = chats.length; n >= 0; n--) {
    try { if (n) store.setItem(KEY, JSON.stringify(chats.slice(0, n))); else store.removeItem(KEY); return chats.slice(0, n); } catch { /* try with one fewer */ }
  }
  return [];
}
export const forgetChats = () => { try { localStorage.removeItem(KEY); sessionStorage.removeItem(OPEN); } catch { /* private mode */ } };
export const openId = () => { try { return sessionStorage.getItem(OPEN); } catch { return null; } };
export const setOpenId = (id) => { try { if (id) sessionStorage.setItem(OPEN, id); else sessionStorage.removeItem(OPEN); } catch { /* private mode */ } };
