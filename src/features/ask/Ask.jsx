import { useEffect, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { ArrowUp, ClockArrowRotateLeft, Plus, StopFill, TrashBin, Xmark } from "@gravity-ui/icons";
import { Button, TextArea } from "@heroui/react";
import { dateLabel, isoDate } from "../../../shared/dates.js";
import { currencySymbol } from "../../../shared/format.js";
import { confirmDelete } from "../../components/ConfirmHost.jsx";
import { InfoTip } from "../../components/InfoTip.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";
import { Empty } from "../../components/Section.jsx";
import { useLook } from "../../hooks/useLook.js";
import { useSystem } from "../settings/system.jsx";
import { useAssistantName } from "./assistantName.js";
import { chatTitle, dayAbove } from "./chats.js";
import { ask, chatId, clearChats, keepTyped, newChat, openChat, removeChat, stop, typed, useChats, useTurns } from "./conversation.js";
import { hideFigures } from "./figures.js";
import { Turn } from "./Turn.jsx";

const IDEAS = ["How much is left to spend this month?", "What do we still need from the food shop?", "What needs doing today?", "When will our debts be cleared?"];

const ABOUT = "Your own AI model, looking up what's in Homestead. It can't change anything, and chats are kept in this browser only";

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
  const setDraft = (v) => { keepTyped(v); setDraftNow(v); };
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

// Desktop: slides in from the right and stays open from page to page. The page makes room on wide screens (layout/Shell.jsx);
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
  useEffect(() => { if (toPanel) openPanel(); }, [toPanel]);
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
