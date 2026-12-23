// Ask: chat about your numbers with your own model (ask.js on the server, set up in Settings → Data).
// The chat lives in memory: it's still there when you come back from another page, and gone when you refresh.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link, Navigate } from "react-router-dom";
import { Button, TextArea } from "@heroui/react";
import { ArrowUp, Plus, StopFill, Xmark } from "@gravity-ui/icons";
import { currencySymbol } from "../calc.js";
import { hideFigures } from "../figures.js";
import { inline } from "../changelog.js";
import { Empty, InfoTip, PageHeader, useLook } from "../ui.jsx";
import { useSystem } from "../system.jsx";
import { useData } from "../data.jsx";

let turns = []; // { id, question, answer, lookups, error, busy }
let stop = null, nextId = 1;
const subs = new Set();
const set = (next) => { turns = next; subs.forEach((f) => f()); };
const patch = (id, p) => set(turns.map((t) => (t.id === id ? { ...t, ...(typeof p === "function" ? p(t) : p) } : t)));

async function ask(question) {
  const id = nextId++;
  const messages = [...turns.filter((t) => t.answer && !t.error).flatMap((t) => [{ role: "user", content: t.question }, { role: "assistant", content: t.answer }]), { role: "user", content: question }];
  set([...turns, { id, question, answer: "", lookups: [], error: null, busy: true }]);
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
        if (e.type === "error") { finished = true; patch(id, { error: e.error }); }
        if (e.type === "done") finished = true;
      }
    }
    if (!finished) throw new Error("The connection dropped before the answer was finished");
  } catch (e) {
    if (mine.signal.aborted) patch(id, (t) => ({ stopped: true, error: t.answer ? null : "Stopped" }));
    else patch(id, { error: e instanceof TypeError ? "The connection dropped. Check Homestead is running and try again" : e.message });
  } finally { patch(id, { busy: false }); if (stop === mine) stop = null; }
}
const retry = (turn) => { set(turns.filter((t) => t.id !== turn.id)); ask(turn.question); };
const newChat = () => { stop?.abort(); set([]); };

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

function Turn({ turn, hide, name }) {
  const shown = (t) => (hide ? hideFigures(t, currencySymbol()) : t);
  return (
    <li className="flex flex-col gap-3">
      <p className="self-end max-w-[85%] rounded-3xl bg-default px-4 py-2.5 whitespace-pre-wrap break-words">{shown(turn.question)}</p>
      <div className="flex flex-col gap-2 break-words" aria-busy={turn.busy}>
        {turn.answer && <Answer text={shown(turn.answer)} />}
        {turn.busy && !turn.answer && <p className="text-muted">{turn.lookups.length ? `${name} is reading your numbers…` : `${name} is thinking…`}</p>}
        {turn.error && <p role="alert" className={turn.stopped ? "text-muted" : "text-danger"}>{turn.error}</p>}
        {turn.error && !turn.busy && <div><Button size="sm" variant="secondary" onPress={() => retry(turn)}>Try again</Button></div>}
        {!turn.busy && !turn.error && (turn.lookups.length > 0
          ? <p className="text-xs text-muted">Looked at {turn.lookups.map((l, i) => (
              <span key={l.label}>{i > 0 && " · "}{l.to ? <Link to={l.to} className="underline underline-offset-2 hover:text-foreground">{l.label}</Link> : l.label}</span>))}</p>
          : /\d/.test(turn.answer) && <p className="text-xs text-muted">Didn't look anything up for this one, so don't rely on any figures in it</p>)}
      </div>
    </li>
  );
}

const IDEAS = ["What bills are due this week?", "How much is left to spend this month?", "When will our debts be cleared?", "How has our net worth changed this year?"];

// What the assistant is called. Changed in Settings → Data, for everyone in the house.
export const DEFAULT_NAME = "Stead";
export const useAssistantName = () => useData().setting("assistant-name", null) || DEFAULT_NAME;
const ABOUT = "Your own AI model, looking up your live numbers. It can't change anything, and chats aren't saved. Models make mistakes, so check anything important";
const useTurns = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => turns);

// The conversation and the box to type in. `box` is what scrolls: the panel's own area, or the whole page on phones.
function Chat({ box, inputRef, footer }) {
  const all = useTurns();
  const { hide } = useLook();
  const name = useAssistantName();
  const [draft, setDraft] = useState("");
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
      ) : <ol className="flex flex-col gap-8 pb-8 text-[15px] leading-relaxed">{all.map((t) => <Turn key={t.id} turn={t} hide={hide} name={name} />)}</ol>}
      <p className="sr-only" role="status">{last && !last.busy && !last.error ? "Answer ready" : ""}</p>
      <form className={`sticky bottom-0 mt-auto pt-2 flex items-end gap-2 ${footer}`} onSubmit={(e) => { e.preventDefault(); send(draft); }}>
        <TextArea ref={inputRef} aria-label="Your question" rows={1} placeholder={`Ask ${name} about your money`} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={4000}
          className="flex-1 min-w-0 resize-none field-sizing-content min-h-11 max-h-40 py-2.5 leading-normal"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft); } }} />
        {busy ? <Button type="button" isIconOnly variant="secondary" className="size-11" aria-label="Stop" onPress={() => stop?.abort()}><StopFill className="size-4" /></Button>
          : <Button type="submit" isIconOnly className="size-11" aria-label="Send" isDisabled={!draft.trim()}><ArrowUp className="size-4" /></Button>}
      </form>
    </>
  );
}

// Desktop: slides in from the right and stays open from page to page. The page makes room on wide screens (Shell in App.jsx);
// on smaller ones it goes over the page. Kept in the page while shut, so what you were typing is still there.
export function AskPanel({ open, onClose }) {
  const all = useTurns();
  const name = useAssistantName();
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
        {all.length > 0 && <Button size="sm" variant="ghost" onPress={newChat}><Plus className="size-4" />New chat</Button>}
        <Button isIconOnly size="sm" variant="ghost" className="text-muted" aria-label="Close Ask" onPress={onClose}><Xmark className="size-4" /></Button>
      </div>
      <div ref={box} className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col px-4 pt-4">
        <Chat box={box} inputRef={input} footer="sidebar-tint pb-4" />
      </div>
    </aside>
  );
}

// Phones: a page of its own. Landing here on a desktop opens the panel instead.
export default function Ask({ wide, openPanel }) {
  const all = useTurns();
  const name = useAssistantName();
  const { system } = useSystem();
  const toPanel = wide && !!system?.ask;
  useEffect(() => { if (toPanel) openPanel(); }, [toPanel]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!system) return null;
  if (toPanel) return <Navigate to="/" replace />;
  if (!system.ask) return (
    <>
      <PageHeader title="Ask" />
      <Empty title="Chat about your own numbers" action={<Link to="/settings?tab=data" className="button button--secondary">Set up a model</Link>}>
        Connect an AI model you choose, including one running at home, and ask it about your bills, budget and savings.
      </Empty>
    </>
  );
  return (
    <div className="max-w-2xl mx-auto w-full flex flex-col -mb-16 min-h-[calc(100dvh-5.75rem-env(safe-area-inset-bottom))] sm:min-h-[calc(100dvh-6.5rem)]">
      <PageHeader title={name} description={ABOUT}>
        {all.length > 0 && <Button variant="secondary" onPress={newChat}><Plus className="size-4" />New chat</Button>}
      </PageHeader>
      <Chat footer="bg-background pb-[calc(1rem+env(safe-area-inset-bottom))]" />
    </div>
  );
}
