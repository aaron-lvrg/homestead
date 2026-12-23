// Ask: chat about your numbers with your own model (ask.js on the server, set up in Settings → Data).
// Chats are kept in this browser (chats.js), so they survive a refresh and you can go back to an old one.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link, Navigate } from "react-router-dom";
import { Button, TextArea, toast } from "@heroui/react";
import { ArrowUp, ClockArrowRotateLeft, Plus, StopFill, TrashBin, Xmark } from "@gravity-ui/icons";
import { currencySymbol, dateLabel, isoDate } from "../calc.js";
import { chatTitle, dayAbove, openId, readChats, setOpenId, toSave, withChat, writeChats } from "../chats.js";
import { hideFigures } from "../figures.js";
import { inline } from "../changelog.js";
import { Empty, InfoTip, Mark, PageHeader, confirmDelete, useLook } from "../ui.jsx";
import { useSystem } from "../system.jsx";
import { useData } from "../data.jsx";

let stop = null, nextId = 1;
let typed = ""; // half-written question, kept while you look at old chats or another page
const awake = (chat) => chat.turns.map((t) => ({ error: null, ...t, id: nextId++, busy: false }));
let chats = readChats();
const reopened = chats.find((c) => c.id === openId());
let chatId = reopened?.id ?? null;
let turns = reopened ? awake(reopened) : []; // { id, question, answer, lookups, error, busy, at }
const subs = new Set();
const set = (next) => { turns = next; subs.forEach((f) => f()); };
const patch = (id, p) => set(turns.map((t) => (t.id === id ? { ...t, ...(typeof p === "function" ? p(t) : p) } : t)));

const setChats = (next) => { chats = writeChats(next); subs.forEach((f) => f()); };
const save = () => { if (turns.length) setChats(withChat(readChats(), toSave(chatId, turns))); }; // read again first: another tab may have added one
window.addEventListener("storage", (e) => { if (e.key === "ask-chats" || e.key === null) { chats = readChats(); subs.forEach((f) => f()); } });
const goTo = (id, next) => { stop?.abort(); chatId = id; setOpenId(id); set(next); };

async function ask(question) {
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
const retry = (turn) => { set(turns.filter((t) => t.id !== turn.id)); ask(turn.question); };
const newChat = () => goTo(null, []);
const openChat = (chat) => { if (chat.id !== chatId) goTo(chat.id, awake(chat)); };
const removeChat = (chat) => {
  setChats(readChats().filter((c) => c.id !== chat.id));
  if (chat.id === chatId) newChat();
  const id = toast("Chat deleted", { timeout: 8000, actionProps: { children: "Undo", variant: "secondary", onPress: () => { setChats(withChat(readChats(), chat)); toast.close(id); } } });
};
export const clearChats = () => { setChats([]); newChat(); };

const Line = ({ text }) => inline(text).map(([kind, t], i) => (kind === "bold" ? <b key={i} className="font-medium">{t}</b> : kind === "code" ? <code key={i}>{t}</code> : t));
// Paragraphs and lists. Headings and links come out as plain text: a model shouldn't be able to put a link in front of you.
function Answer({ text }) {
  const blocks = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim(), item = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)/);
    if (item) { if (blocks.at(-1)?.items) blocks.at(-1).items.push(item[1]); else blocks.push({ items: [item[1]] }); }
    else if (line) blocks.push({ text: line.replace(/^#+\s*/, "") });
  }
  return blocks.map((b, i) => (b.items
    ? <ul key={i} className="flex flex-col gap-1 pl-4 list-[square] marker:text-accent">{b.items.map((t, j) => <li key={j} className="pl-1"><Line text={t} /></li>)}</ul>
    : <p key={i}><Line text={b.text} /></p>));
}

// Who's talking: the house, in your two colours
function Speaker({ name }) {
  const { ownerColor } = useData();
  return <p className="flex items-center gap-1.5 text-xs font-medium text-muted"><Mark a={ownerColor("a")} b={ownerColor("b")} className="w-4 shrink-0" />{name}</p>;
}

function Turn({ turn, day, hide, name }) {
  const shown = (t) => (hide ? hideFigures(t, currencySymbol()) : t);
  return (
    <li className="flex flex-col gap-3">
      {day && <p className="text-xs text-muted text-center">{day === isoDate() ? "Today" : dateLabel(day)}</p>}
      <p className="self-end max-w-[85%] rounded-3xl bg-default px-4 py-2.5 whitespace-pre-wrap break-words">{shown(turn.question)}</p>
      <div className="flex flex-col gap-2 break-words" aria-busy={turn.busy}>
        <Speaker name={name} />
        {turn.answer && <Answer text={shown(turn.answer)} />}
        {turn.busy && !turn.answer && <p className="text-muted">{turn.lookups.length ? `${name} is looking it up…` : `${name} is thinking…`}</p>}
        {turn.error && <p role="alert" className={turn.stopped ? "text-muted" : "text-danger"}>{turn.error}</p>}
        {turn.error && !turn.busy && <div><Button size="sm" variant="secondary" onPress={() => retry(turn)}>Try again</Button></div>}
        {!turn.busy && !turn.error && (turn.lookups.length > 0
          ? <p className="text-xs text-muted">Looked at {turn.lookups.map((l, i) => (
              <span key={l.label}>{i > 0 && " · "}{l.to ? <Link to={l.to} className="underline underline-offset-2 hover:text-foreground">{l.label}</Link> : l.label}</span>))}</p>
          : <p className="text-xs text-muted">Didn't look anything up for this one</p>)}
        {!turn.busy && turn.note && <p className="text-xs text-warning">{turn.note}</p>}
      </div>
    </li>
  );
}

const IDEAS = ["How much is left to spend this month?", "What do we still need from the food shop?", "What needs doing today?", "When will our debts be cleared?"];

// What the assistant is called. Changed in Settings → Data, for everyone in the house.
export const DEFAULT_NAME = "Stead";
export const useAssistantName = () => useData().setting("assistant-name", null) || DEFAULT_NAME;
const ABOUT = "Your own AI model, looking up what's in Homestead. It can't change anything, and chats are kept in this browser only";
const watch = (f) => (subs.add(f), () => subs.delete(f));
const useTurns = () => useSyncExternalStore(watch, () => turns);
const useChats = () => useSyncExternalStore(watch, () => chats);

// Old chats, in place of the conversation until you pick one
function RecentChats({ onDone }) {
  const list = useChats();
  const { hide } = useLook();
  const clear = async () => { if (await confirmDelete("Delete every chat?", "They're only kept in this browser, so they can't be brought back.", "Delete all")) { clearChats(); onDone(); } };
  return (
    <div className="flex flex-col gap-3 pb-8">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-medium">Recent chats</h3>
        <Button size="sm" variant="ghost" onPress={onDone}>Back to chat</Button>
      </div>
      {list.length === 0 ? <p className="text-sm text-muted">Nothing here yet. Your last 20 chats will be kept in this browser</p> : (
        <>
          <ul className="flex flex-col">{list.map((c) => {
            const title = hide ? hideFigures(chatTitle(c), currencySymbol()) : chatTitle(c), day = isoDate(new Date(c.at));
            return (
              <li key={c.id} className="flex items-center gap-1 border-b border-separator">
                <button type="button" aria-current={c.id === chatId || undefined} onClick={() => { openChat(c); onDone(); }} className="flex-1 min-w-0 py-2.5 text-left rounded-lg hover:text-accent">
                  <span className="block truncate text-sm">{title}</span>
                  <span className="block text-xs text-muted">{day === isoDate() ? "Today" : dateLabel(day)}{c.id === chatId && " · Open now"}</span>
                </button>
                <Button isIconOnly size="sm" variant="ghost" className="text-muted" aria-label={`Delete chat: ${title}`} onPress={() => removeChat(c)}><TrashBin className="size-4" /></Button>
              </li>
            );
          })}</ul>
          <p className="text-xs text-muted">Kept in this browser only, so anyone who uses it can read them. Older answers show the figures from that day</p>
          <div><Button size="sm" variant="ghost" className="text-danger" onPress={clear}>Delete all</Button></div>
        </>
      )}
    </div>
  );
}

// The buttons beside the assistant's name: old chats, and a new one
function ChatButtons({ listing, setListing, size }) {
  const all = useTurns(), list = useChats();
  return <>
    {list.length > 0 && <Button isIconOnly={!!size} size={size} variant={size ? "ghost" : "secondary"} className={size && "text-muted"} aria-label="Recent chats" aria-pressed={listing} onPress={() => setListing(!listing)}><ClockArrowRotateLeft className="size-4" />{!size && "Recent chats"}</Button>}
    {all.length > 0 && <Button size={size} variant={size ? "ghost" : "secondary"} onPress={() => { newChat(); setListing(false); }}><Plus className="size-4" />New chat</Button>}
  </>;
}

// The conversation and the box to type in. `box` is what scrolls: the panel's own area, or the whole page on phones.
function Chat({ box, inputRef, footer }) {
  const all = useTurns();
  const { hide } = useLook();
  const name = useAssistantName();
  const [draft, setDraftNow] = useState(typed);
  const setDraft = (v) => { typed = v; setDraftNow(v); };
  const busy = all.some((t) => t.busy);
  const last = all.at(-1);
  // follow the answer down, unless you've scrolled up to read something
  const follow = useRef(true);
  useEffect(() => {
    const el = box?.current ?? document.documentElement, from = box ? el : window;
    const onScroll = () => { follow.current = el.clientHeight + el.scrollTop > el.scrollHeight - 160; };
    from.addEventListener("scroll", onScroll, { passive: true });
    return () => from.removeEventListener("scroll", onScroll);
  }, [box]);
  useEffect(() => { follow.current = true; }, [last?.id]);
  useEffect(() => { const el = box?.current ?? document.documentElement; if (last && follow.current) el.scrollTo(0, el.scrollHeight); }, [last, box]);
  const send = (text) => { if (!text.trim() || busy) return; setDraft(""); ask(text.trim()); };
  return (
    <>
      {all.length === 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted">Try one of these</p>
          <div className="flex flex-col items-start gap-2">{IDEAS.map((q) => <Button key={q} size="sm" variant="secondary" onPress={() => send(q)}>{q}</Button>)}</div>
        </div>
      ) : <ol className="flex flex-col gap-8 pb-8 text-[15px] leading-relaxed">{all.map((t, i) => <Turn key={t.id} turn={t} day={dayAbove(all, i)} hide={hide} name={name} />)}</ol>}
      <p className="sr-only" role="status">{last && !last.busy && !last.error ? "Answer ready" : ""}</p>
      <form className={`sticky bottom-0 mt-auto pt-2 flex flex-col gap-2 ${footer}`} onSubmit={(e) => { e.preventDefault(); send(draft); }}>
        <div className="flex items-end gap-2">
        <TextArea ref={inputRef} aria-label="Your question" rows={1} placeholder={`Ask ${name} a question`} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={4000}
          className="flex-1 min-w-0 resize-none field-sizing-content min-h-11 max-h-40 py-2.5 leading-normal"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft); } }} />
        {busy ? <Button type="button" isIconOnly variant="secondary" className="size-11" aria-label="Stop" onPress={() => stop?.abort()}><StopFill className="size-4" /></Button>
          : <Button type="submit" isIconOnly className="size-11" aria-label="Send" isDisabled={!draft.trim()}><ArrowUp className="size-4" /></Button>}
        </div>
        <p className="text-xs text-muted text-center">{name} can get things wrong. It depends on your model and what's in Homestead, so check before you decide</p>
      </form>
    </>
  );
}

// Desktop: slides in from the right and stays open from page to page. The page makes room on wide screens (Shell in App.jsx);
// on smaller ones it goes over the page. Kept in the page while shut, so what you were typing is still there.
export function AskPanel({ open, onClose }) {
  const name = useAssistantName();
  const [listing, setListing] = useState(false);
  const box = useRef(null), input = useRef(null), was = useRef(open);
  useEffect(() => {
    if (open && !was.current) input.current?.focus({ preventScroll: true }); // not when it was already open as the page loaded
    was.current = open;
  }, [open]);
  return (
    <aside id="ask-panel" aria-label="Ask" inert={!open} onKeyDown={(e) => { if (e.key === "Escape" && !e.defaultPrevented) onClose(); }}
      className={`hidden lg:flex flex-col fixed right-0 inset-y-0 z-30 w-[380px] sidebar-tint border-l border-separator duration-250 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${
        open ? "transition-[translate] max-2xl:shadow-2xl" : "transition-[translate,visibility] translate-x-full invisible" /* visible at once when opening, or it can't take the focus */}`}>
      <div className="h-14 shrink-0 flex items-center gap-1 pl-4 pr-2 border-b border-separator">
        <h2 className="font-display text-lg font-medium mr-auto flex items-center gap-1">{name}<InfoTip label={`About ${name}`}>{ABOUT}</InfoTip></h2>
        <ChatButtons size="sm" listing={listing} setListing={setListing} />
        <Button isIconOnly size="sm" variant="ghost" className="text-muted" aria-label="Close Ask" onPress={onClose}><Xmark className="size-4" /></Button>
      </div>
      <div ref={box} className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col px-4 pt-4">
        {listing ? <RecentChats onDone={() => setListing(false)} /> : <Chat box={box} inputRef={input} footer="sidebar-tint pb-4" />}
      </div>
    </aside>
  );
}

// Phones: a page of its own. Landing here on a desktop opens the panel instead.
export default function Ask({ wide, openPanel }) {
  const name = useAssistantName();
  const [listing, setListing] = useState(false);
  const { system } = useSystem();
  const toPanel = wide && !!system?.ask;
  useEffect(() => { if (toPanel) openPanel(); }, [toPanel]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!system) return null;
  if (toPanel) return <Navigate to="/" replace />;
  if (!system.ask) return (
    <>
      <PageHeader title="Ask" />
      <Empty title="Chat about your home and money" action={<Link to="/settings?tab=data" className="button button--secondary">Set up a model</Link>}>
        Connect an AI model you choose, including one running at home, and ask it about your budget, food shop, routine and to-dos.
      </Empty>
    </>
  );
  return (
    <div className="max-w-2xl mx-auto w-full flex flex-col -mb-16 min-h-[calc(100dvh-5.75rem-env(safe-area-inset-bottom))] sm:min-h-[calc(100dvh-6.5rem)]">
      <PageHeader title={name} description={ABOUT}>
        <ChatButtons listing={listing} setListing={setListing} />
      </PageHeader>
      {listing ? <RecentChats onDone={() => setListing(false)} /> : <Chat footer="bg-background pb-[calc(1rem+env(safe-area-inset-bottom))]" />}
    </div>
  );
}
