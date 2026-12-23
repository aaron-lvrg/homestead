import { useSyncExternalStore } from "react";
import { toast } from "@heroui/react";
import { openId, readChats, setOpenId, toSave, withChat, writeChats } from "./chats.js";

export let stop = null, nextId = 1;
export let typed = ""; // half-written question, kept while you look at old chats or another page
export const keepTyped = (v) => { typed = v; };
const awake = (chat) => chat.turns.map((t) => ({ error: null, ...t, id: nextId++, busy: false }));
let chats = readChats();
const reopened = chats.find((c) => c.id === openId());
export let chatId = reopened?.id ?? null;
let turns = reopened ? awake(reopened) : []; // { id, question, answer, lookups, error, busy, at }
const subs = new Set();
const set = (next) => { turns = next; subs.forEach((f) => f()); };
const patch = (id, p) => set(turns.map((t) => (t.id === id ? { ...t, ...(typeof p === "function" ? p(t) : p) } : t)));

const setChats = (next) => { chats = writeChats(next); subs.forEach((f) => f()); };
const save = () => { if (turns.length) setChats(withChat(readChats(), toSave(chatId, turns))); }; // read again first: another tab may have added one
window.addEventListener("storage", (e) => { if (e.key === "ask-chats" || e.key === null) { chats = readChats(); subs.forEach((f) => f()); } });
const goTo = (id, next) => { stop?.abort(); chatId = id; setOpenId(id); set(next); };

export async function ask(question) {
  const id = nextId++;
  if (!chatId) { chatId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`; setOpenId(chatId); }
  const messages = [...turns.filter((t) => t.answer && !t.error).flatMap((t) => [{ role: "user", content: t.question }, { role: "assistant", content: t.answer }]), { role: "user", content: question }];
  set([...turns, { id, question, answer: "", lookups: [], error: null, busy: true, at: Date.now() }]);
  save(); // so a refresh now doesn't lose the question
  const mine = (stop = new AbortController());
  let finished = false;
  try {
    const res = await fetch("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages }), signal: mine.signal });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Something went wrong. Try again");
    const reader = res.body.getReader(), decoder = new TextDecoder();
    let left = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const lines = (left + decoder.decode(value, { stream: true })).split("\n");
      left = lines.pop();
      for (const line of lines.filter((l) => l.trim())) {
        const e = JSON.parse(line);
        if (e.type === "text") patch(id, { answer: e.text });
        if (e.type === "lookup") patch(id, (t) => ({ lookups: t.lookups.some((l) => l.label === e.label) ? t.lookups : [...t.lookups, { label: e.label, to: e.to }] }));
        if (e.type === "note") patch(id, { note: e.text });
        if (e.type === "error") { finished = true; patch(id, { error: e.error }); }
        if (e.type === "done") finished = true;
      }
    }
    if (!finished) throw new Error("The connection dropped before the answer was finished");
  } catch (e) {
    if (mine.signal.aborted) patch(id, (t) => ({ stopped: true, error: t.answer ? null : "Stopped" }));
    else patch(id, { dropped: e instanceof TypeError, error: e instanceof TypeError ? "The connection dropped. Check Homestead is running and try again" : e.message });
  } finally {
    patch(id, { busy: false });
    if (stop === mine) stop = null;
    if (turns.some((t) => t.id === id)) save(); // unless you've moved to another chat, where it's already down as interrupted
  }
}
export const retry = (turn) => { set(turns.filter((t) => t.id !== turn.id)); ask(turn.question); };
export const newChat = () => goTo(null, []);
export const openChat = (chat) => { if (chat.id !== chatId) goTo(chat.id, awake(chat)); };
export const removeChat = (chat) => {
  setChats(readChats().filter((c) => c.id !== chat.id));
  if (chat.id === chatId) newChat();
  const id = toast("Chat deleted", { timeout: 8000, actionProps: { children: "Undo", variant: "secondary", onPress: () => { setChats(withChat(readChats(), chat)); toast.close(id); } } });
};
export const clearChats = () => { setChats([]); newChat(); };

const watch = (f) => (subs.add(f), () => subs.delete(f));
export const useTurns = () => useSyncExternalStore(watch, () => turns);
export const useChats = () => useSyncExternalStore(watch, () => chats);
