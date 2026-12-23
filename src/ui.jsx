// Small shared building blocks so every page looks and behaves the same.
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { AlertDialog, Button, Card, Dropdown, Input, Label, ListBox, Modal, Popover, Select, toast } from "@heroui/react";
import { ChevronDown, ChevronLeft, ChevronRight, CircleInfo, Lock, TrashBin, Xmark } from "@gravity-ui/icons";
import { useData } from "./data.jsx";
import { hideMoney, money } from "./calc.js";

// Explanations sit behind a small ⓘ beside a heading: hover on a computer, tap on a phone.
// (A plain tooltip can't be opened by touch, so this is a popover that also opens on mouse hover.)
export function InfoTip({ children, label = "What's this?" }) {
  const [open, setOpen] = useState(false);
  const timer = useRef(null);
  // mouse only: open on hover, close a moment after leaving (so moving onto the bubble doesn't close it)
  const enter = (e) => { if (e.pointerType !== "mouse") return; clearTimeout(timer.current); setOpen(true); };
  const leave = (e) => { if (e.pointerType !== "mouse") return; clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(false), 150); };
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <Popover isOpen={open} onOpenChange={setOpen}>
      <Popover.Trigger aria-label={label} onPointerEnter={enter} onPointerLeave={leave}
        className="inline-grid place-items-center size-5 -my-1 rounded-full text-muted hover:text-foreground align-middle cursor-help">
        <CircleInfo className="size-3.5" />
      </Popover.Trigger>
      {/* non-modal: no invisible page cover, which made the hover flicker (cover → "left the icon" → close → reopen) */}
      <Popover.Content placement="top" isNonModal className="max-w-72" onPointerEnter={enter} onPointerLeave={leave}>
        <Popover.Dialog className="text-sm leading-snug font-normal">{children}</Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}

// description: the explanation, behind an ⓘ. meta: a short live fact that stays visible (a month, a count).
export function PageHeader({ title, description, meta, children }) {
  return (
    // phones: centred, and the header's buttons share the full width (one button on its own fills it)
    <div className="flex flex-col items-center text-center sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:text-left gap-4 mb-8">
      <div className="min-w-0">
        <h1 className="text-[32px] leading-[1.15] font-normal flex items-center justify-center sm:justify-start gap-1">
          {title}{description && <InfoTip label={`About ${title}`}>{description}</InfoTip>}
        </h1>
        {meta && <p className="text-muted mt-1 text-[15px]">{meta}</p>}
      </div>
      {children && <div className="page-actions flex sm:flex-wrap justify-center gap-2 w-full sm:w-auto [&>*]:flex-1 sm:[&>*]:flex-none">{children}</div>}
    </div>
  );
}

// A stat is a number: label, figure, and what it compares to. Colour only for good/bad change.
// Add up: tap amounts anywhere (bills, budget lines, joint payments, list items) and the pill bottom right totals them.
// One shared pick list for the page, cleared when you change page. id -> amount.
let picked = new Map();
const pickSubs = new Set();
const setPicked = (next) => { picked = next; pickSubs.forEach((f) => f()); };
export const togglePick = (id, amount) => { const m = new Map(picked); m.has(id) ? m.delete(id) : m.set(id, amount); setPicked(m); };
export const clearPicks = () => { if (picked.size) setPicked(new Map()); };
export const usePicks = () => useSyncExternalStore((f) => (pickSubs.add(f), () => pickSubs.delete(f)), () => picked);
export function usePick(id, amount) {
  const on = usePicks().has(id);
  // keep a picked amount current if it's edited while picked
  useEffect(() => { if (on && picked.get(id) !== amount) setPicked(new Map(picked).set(id, amount)); }, [on, id, amount]);
  return [on, () => togglePick(id, amount)];
}

// A tappable amount: tangerine when it's in the total. Stops the tap opening the row it sits in.
export function Pickable({ id, amount, children, className = "" }) {
  const [on, toggle] = usePick(id, amount);
  const stop = (e) => e.stopPropagation();
  return (
    <button type="button" aria-pressed={on} title={on ? "Take out of the total" : "Add to the total"}
      onPointerDown={stop} onKeyDown={stop} onClick={(e) => { stop(e); toggle(); }}
      className={`rounded-lg px-1.5 -mx-1.5 py-0.5 tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-focus ${
        on ? "bg-accent text-accent-foreground" : "hover:bg-default"} ${className}`}>
      {children}
    </button>
  );
}

export function PickTotal() {
  const picks = usePicks();
  if (!picks.size) return null;
  let total = 0; for (const v of picks.values()) total += Number(v) || 0;
  return (
    <div role="status" className="moment-in fixed z-40 right-[calc(1rem+var(--panel,0px))] bottom-[calc(1rem+env(safe-area-inset-bottom))] sm:right-[calc(1.5rem+var(--panel,0px))] sm:bottom-6 flex items-center gap-3 rounded-full bg-foreground text-background pl-5 pr-1.5 py-1.5 shadow-[var(--overlay-shadow)]">
      <span className="text-sm opacity-70">{picks.size} item{picks.size === 1 ? "" : "s"}</span>
      <span className="text-lg font-medium tabular-nums"><Rolling>{money(total)}</Rolling></span>
      <button type="button" onClick={clearPicks} aria-label="Clear the total"
        className="size-8 grid place-items-center rounded-full hover:bg-background/15 transition-colors"><Xmark className="size-4" /></button>
    </div>
  );
}

// Rolls the number inside a formatted figure ("£5,190.00", "+£3,570", "7 days") from its last value to the new one.
// Only when the text around the number stays the same, so "Feb 2029" -> "Mar 2029" just swaps.
// ponytail: reads "1,234.56" style numbers; other locales' separators just snap at the end, add Intl parsing if that matters.
const FIGURE = /\d[\d,]*(?:\.\d+)?/;
const parseFigure = (t) => {
  const m = typeof t === "string" && t.match(FIGURE);
  return m && { pre: t.slice(0, m.index), post: t.slice(m.index + m[0].length), n: Number(m[0].replace(/,/g, "")),
    dp: (m[0].split(".")[1] || "").length, group: m[0].includes(",") };
};
export function Rolling({ children, ms = 450 }) {
  const [frame, setFrame] = useState(null);
  const last = useRef(children);
  useLayoutEffect(() => {
    const a = parseFigure(last.current), b = parseFigure(children);
    last.current = children;
    if (!a || !b || a.pre !== b.pre || a.post !== b.post || a.n === b.n || matchMedia("(prefers-reduced-motion: reduce)").matches) return setFrame(null);
    const fmt = (v) => b.pre + v.toLocaleString("en-US", { minimumFractionDigits: b.dp, maximumFractionDigits: b.dp, useGrouping: a.group || b.group }) + b.post;
    const t0 = performance.now();
    let raf;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      if (k === 1) return setFrame(null);
      setFrame(fmt(a.n + (b.n - a.n) * (1 - (1 - k) ** 3)));
      raf = requestAnimationFrame(step);
    };
    setFrame(fmt(a.n));
    raf = requestAnimationFrame(step);
    const end = setTimeout(() => { cancelAnimationFrame(raf); setFrame(null); }, ms + 100); // never left mid-roll if frames stall (hidden tab)
    return () => { cancelAnimationFrame(raf); clearTimeout(end); };
  }, [children, ms]);
  return <Amount>{frame ?? children}</Amount>;
}

// Money set like a bank app: the pounds big, the £ and the pence smaller ("£62.91"). Anything that isn't a money string
// (no currency sign in front, e.g. "3 days" or "1.234,56 €") is left as it is.
// `row`: in a list, where a small £ would be too tiny, only the pence shrink.
export function Amount({ children, row = false }) {
  const m = typeof children === "string" && children.match(/^([+−-]?)([^\d\s+−-]+)([\d,]+)(\.\d+)?$/);
  if (!m) return children ?? null;
  return <>{m[1]}{row ? m[2] : <span className="text-[0.62em]">{m[2]}</span>}{m[3]}{m[4] && <span className={row ? "text-[0.75em]" : "text-[0.62em]"}>{m[4]}</span>}</>;
}

// A number: label, figure, hint. A card on Today; on the other pages the first in a stat-row is big and the rest sit beside it (index.css).
export function Stat({ label, value, hint, tone }) {
  const toneClass = { good: "text-success", bad: "text-danger" }[tone] || "";
  return (
    <Card className="stat p-4 sm:p-5">
      <Card.Content className="gap-1 flex-1">
        <span className="figure"><Rolling>{value}</Rolling></span>
        <span className="text-sm text-muted">{label}</span>
        {hint && <span className={`stat-hint text-xs mt-auto pt-3 ${toneClass || "text-muted"}`}>{hint}</span>}
      </Card.Content>
    </Card>
  );
}

export function Section({ title, description, meta, action, children, className = "" }) {
  return (
    <Card className={`section p-4 sm:p-6 gap-4 ${className}`}>
      {(title || action) && (
        <Card.Header className="flex-row items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <Card.Title className="section-title text-[15px] font-medium flex items-center gap-0.5">
              {title}{description && <InfoTip label={`About ${typeof title === "string" ? title : "this"}`}>{description}</InfoTip>}
            </Card.Title>
            {meta && <Card.Description className="text-sm text-muted">{meta}</Card.Description>}
          </div>
          {action}
        </Card.Header>
      )}
      <Card.Content className="gap-4 flex-1">{children}</Card.Content>
    </Card>
  );
}

export function Empty({ title, children, action }) {
  return (
    <div className="border border-dashed border-border rounded-3xl px-6 py-12 text-center flex flex-col items-center gap-2">
      <p className="font-medium">{title}</p>
      {children && <p className="text-sm text-muted max-w-md">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

// Text/number input that saves on blur or Enter, not on every keystroke.
export function CommitInput({ value, onCommit, type = "text", label, className = "", placeholder, prefix }) {
  const [v, setV] = useState(value ?? "");
  useEffect(() => setV(value ?? ""), [value]);
  const commit = () => {
    const out = type === "number" ? (v === "" ? null : Number(v)) : v;
    if (out !== (value ?? (type === "number" ? null : ""))) onCommit(out);
  };
  return (
    <div className={`relative ${className}`}>
      {prefix && <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted text-sm pointer-events-none">{prefix}</span>}
      <Input aria-label={label} type={type} step={type === "number" ? "0.01" : undefined} inputMode={type === "number" ? "decimal" : undefined}
        value={v} placeholder={placeholder} className={`w-full ${prefix ? "pl-7" : ""} ${type === "number" ? "tabular-nums" : ""}`}
        onChange={(e) => setV(e.target.value)} onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
    </div>
  );
}

export function Pick({ label, value, onChange, options, hideLabel, className = "", placeholder = "Choose…" }) {
  return (
    <Select className={className} aria-label={label} value={value ?? null} placeholder={placeholder}
      onChange={(k) => onChange(k)}>
      {!hideLabel && <Label>{label}</Label>}
      <Select.Trigger><Select.Value /><Select.Indicator /></Select.Trigger>
      <Select.Popover>
        <ListBox>
          {options.map((o) => (
            <ListBox.Item key={o.id} id={o.id} textValue={o.label}>{o.label}<ListBox.ItemIndicator /></ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}

export function useOwnerOptions() {
  const { people } = useData();
  return [{ id: "joint", label: "Joint" }, { id: "a", label: people.a }, { id: "b", label: people.b }];
}

// Whose money it is: quiet text, not a coloured pill.
export function OwnerChip({ owner }) {
  const { ownerName, ownerColor } = useData();
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted">
      <span aria-hidden className="size-2 swatch" style={{ background: ownerColor(owner) }} />{ownerName(owner)}
    </span>
  );
}

// Meta line: small muted items separated by middle dots.
export function Meta({ children }) {
  const items = [children].flat().filter(Boolean);
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
      {/* the dots are drawn in index.css, so an item hidden at this width takes its dot with it */}
      {items.map((c, i) => <span key={i} className="meta-item">{c}</span>)}
    </span>
  );
}

// The logo: the two of you, in your own colours, under one roof. The roof takes the text colour.
export const ROOF = "M7 24 L24 9 L41 24";
export function Mark({ a = "#5b7fa6", b = "#c8553d", className = "" }) {
  return (
    <svg viewBox="4 6 40 34" className={className} aria-hidden>
      <path d={ROOF} fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="10.5" y="27" width="12" height="12" rx="3.4" fill={a} />
      <rect x="25.5" y="27" width="12" height="12" rx="3.4" fill={b} />
    </svg>
  );
}

// Signature: a pencil tick, drawn the way you'd tick a line in a paper ledger.
// Used only for things you have done (checklist, bought items).
// True once something is ticked in front of you, so ticks draw themselves then and not every time a page opens.
export function useJustDone(done) {
  const was = useRef(done);
  useEffect(() => { if (!done) was.current = false; }, [done]);
  return done && !was.current;
}

export function Tick({ done, className = "size-5" }) {
  const just = useJustDone(!!done);
  return (
    <svg viewBox="0 0 20 20" className={`${className} shrink-0`} aria-hidden fill="none">
      <rect x="1.5" y="1.5" width="17" height="17" rx="4.8" className={done ? "fill-transparent" : "stroke-[var(--border)]"} strokeWidth="1.5" />
      {done && (
        <path pathLength="1" className={just ? "tick-draw" : undefined} d="M4.2 10.6c1.1.6 2.3 1.7 3.3 3.2.3.4.8.4 1-.1 1.6-3.5 3.9-6.6 7.4-9.3" stroke="var(--accent)"
          strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}

// Something that opens underneath a row: slides open and shut. Closed content can't be seen, clicked or tabbed to.
export function Reveal({ open, className = "", children }) {
  return <div className={`reveal ${className}`} data-open={!!open}><div>{children}</div></div>;
}

// Cards that change place glide there instead of jumping. Put data-glide={id} on each; `skip` is the one being dragged.
export function useGlide(skip) {
  const box = useRef(null);
  const last = useRef({ width: 0, at: new Map() });
  useLayoutEffect(() => {
    if (!box.current) return;
    const home = box.current.getBoundingClientRect();
    const at = new Map();
    const { width, at: before } = last.current;
    const still = width !== home.width || matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const el of box.current.querySelectorAll("[data-glide]")) {
      const r = el.getBoundingClientRect(), id = el.dataset.glide;
      const now = { x: r.left - home.left, y: r.top - home.top };
      at.set(id, now);
      const old = before.get(id);
      if (still || id === skip || !before.size) continue;
      const ease = { duration: 320, easing: "cubic-bezier(0.32, 0.72, 0, 1)" };
      if (!old) el.animate([{ opacity: 0, transform: "scale(0.97)" }, {}], ease);
      else if (Math.hypot(old.x - now.x, old.y - now.y) > 2) el.animate([{ transform: `translate(${old.x - now.x}px, ${old.y - now.y}px)` }, {}], ease);
    }
    last.current = { width: home.width, at };
  });
  return box;
}

// A field inside FormModal: plain named input so FormData picks it up.
export function Field({ label, name, type = "text", defaultValue, required, hint, placeholder, min, step }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <Input id={id} name={name} type={type} defaultValue={defaultValue ?? ""} required={required} placeholder={placeholder}
        min={min} step={step ?? (type === "number" ? "0.01" : undefined)} inputMode={type === "number" ? "decimal" : undefined} />
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </div>
  );
}

export function SelectField({ label, name, options, defaultValue, onChange, hint }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <select id={id} name={name} defaultValue={defaultValue} onChange={onChange && ((e) => onChange(e.target.value))} className="picker">
        {options.map((o) => <option key={o.id} value={o.id} disabled={o.disabled}>{o.label}</option>)}
      </select>
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </div>
  );
}

// An on/off setting: the words on the left, the switch on the right. `end` sits beside the switch (e.g. a time).
// A small square saying how something is doing. The words beside it say the same, so nobody has to rely on the colour.
const STATUS = { good: "bg-success", check: "bg-warning", bad: "bg-danger", unknown: "bg-muted" };
export const StatusMark = ({ status }) => <span aria-hidden className={`inline-block size-2 shrink-0 swatch ${STATUS[status]}`} />;

// One line of settings: what it is on the left, its button on the right. Lines up with Toggle. `children` open underneath.
export function SettingRow({ label, hint, status, action, children }) {
  return (
    <div className="py-3 border-b border-separator first:pt-0 last:border-0 last:pb-0">
      <div className="flex items-center gap-4">
        <div className="flex-1 min-w-0">
          <span className="flex items-center gap-2 text-[15px]">{status && <StatusMark status={status} />}<span className="min-w-0 break-words">{label}</span></span>
          {hint && <span className="block text-xs text-muted mt-0.5 break-words">{hint}</span>}
        </div>
        {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
      </div>
      {children}
    </div>
  );
}

export function Toggle({ label, hint, checked, onChange, end }) {
  const id = useId();
  return (
    <div className="flex items-center gap-4 py-3 border-b border-separator first:pt-0 last:border-0 last:pb-0">
      <label htmlFor={id} className="flex-1 min-w-0 cursor-pointer">
        <span className="block text-[15px]">{label}</span>
        {hint && <span className="block text-xs text-muted mt-0.5">{hint}</span>}
      </label>
      {end}
      <input id={id} type="checkbox" role="switch" className="toggle" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </div>
  );
}

// Modal with a form. onSubmit gets the form values as an object; numbers are converted for `numbers` keys.
export function FormModal({ isOpen, onClose, title, submitLabel = "Save", onSubmit, numbers = [], children, onDelete }) {
  const formId = useId();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!isOpen) return;
    const t = setTimeout(() => document.getElementById(formId)?.querySelector("input")?.focus(), 50);
    return () => clearTimeout(t);
  }, [isOpen, formId]);
  const submit = async (e) => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    for (const k of numbers) values[k] = values[k] === "" ? 0 : Number(values[k]);
    setBusy(true);
    try { await onSubmit(values); onClose(); } catch { /* stay open */ } finally { setBusy(false); }
  };
  return (
    <Modal>
      <Modal.Backdrop isOpen={isOpen} onOpenChange={(o) => !o && onClose()}>
        <Modal.Container>
          <Modal.Dialog className="sm:max-w-md">
            <Modal.CloseTrigger />
            <Modal.Header><Modal.Heading>{title}</Modal.Heading></Modal.Header>
            <Modal.Body>
              <form id={formId} onSubmit={submit} className="flex flex-col gap-4">{children}</form>
            </Modal.Body>
            <Modal.Footer className="flex justify-between">
              <div>{onDelete && <Button variant="danger-soft" onPress={async () => { if (await onDelete()) onClose(); }}>Delete</Button>}</div>
              <div className="flex gap-2">
                <Button variant="secondary" onPress={onClose}>Cancel</Button>
                <Button type="submit" form={formId} isPending={busy}>{submitLabel}</Button>
              </div>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

// Open/close state for a modal that edits one record (null = closed, {} = new, row = edit).
export function useEditor() {
  const [editing, setEditing] = useState(null);
  return { editing, open: (row = {}) => setEditing(row), close: () => setEditing(null), isOpen: editing !== null };
}

// In-app delete confirmation. `await confirmDelete(title, body)` resolves true only if they press Delete.
// <ConfirmHost /> (mounted once in App) renders the dialog; this bridge lets any handler await it.
let openConfirm = null;
export const confirmDelete = (title, body, action = "Delete") =>
  openConfirm ? new Promise((resolve) => openConfirm({ title, body, action, resolve })) : Promise.resolve(window.confirm(title));

export function ConfirmHost() {
  const [req, setReq] = useState(null);
  useEffect(() => { openConfirm = setReq; return () => { openConfirm = null; }; }, []);
  const answer = (ok) => { req?.resolve(ok); setReq(null); };
  return (
    <AlertDialog.Backdrop isOpen={!!req} onOpenChange={(open) => !open && answer(false)} isKeyboardDismissDisabled={false}>
      <AlertDialog.Container>
        <AlertDialog.Dialog className="sm:max-w-[420px]">
          <AlertDialog.Header>
            <AlertDialog.Icon status="danger"><TrashBin className="size-5" /></AlertDialog.Icon>
            <AlertDialog.Heading>{req?.title}</AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body>
            <p className="text-sm text-muted">{req?.body ? `${req.body} ` : ""}This can't be undone.</p>
          </AlertDialog.Body>
          <AlertDialog.Footer>
            <Button variant="secondary" onPress={() => answer(false)}>Cancel</Button>
            <Button variant="danger" onPress={() => answer(true)}>{req?.action}</Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}

// Line/area chart over dated points. series: [{key, label, color}], data: [{date, [key]: number}]
import { Area, AreaChart, Bar, BarChart, Cell, Pie, PieChart, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { dateLabel, money0 } from "./calc.js";

const axis = { fontSize: 12, fill: "var(--color-muted)" };
const tooltipStyle = {
  contentStyle: { background: "var(--color-overlay)", border: "1px solid var(--color-border)", borderRadius: 12, fontSize: 13 },
  labelStyle: { color: "var(--color-muted)" },
};

// SVG presentation attributes can't read CSS variables, so resolve "var(--x)" to real colours,
// re-resolving when the theme class on <html> changes.
export function useResolvedColors(colors) {
  const read = () => colors.map((c) => {
    const m = /^var\((--[\w-]+)\)$/.exec(c);
    return m ? getComputedStyle(document.documentElement).getPropertyValue(m[1]).trim() || c : c;
  });
  const [out, setOut] = useState(read);
  const key = colors.join();
  useEffect(() => {
    setOut(read());
    const o = new MutationObserver(() => setOut(read()));
    o.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
    return () => o.disconnect();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return out;
}

// Chart look borrowed from BoardUI's chart cards: no gridlines, a dashed hover line, a glowing active dot,
// and (with `headline`) a big figure above the chart that follows the pointer instead of a tooltip box.
const hoverIndex = (set) => (st) => {
  const i = Number(st?.activeTooltipIndex);
  set(st?.isTooltipActive && Number.isFinite(i) ? i : null);
};
const cursorLine = { stroke: "var(--color-border)", strokeWidth: 1, strokeDasharray: "4 4" };

// A plain point on a line chart
export const Point = ({ cx, cy, fill, ring }) => (cx == null || cy == null ? null
  : <rect x={cx - 3.5} y={cy - 3.5} width={7} height={7} rx={2} fill={fill} stroke={ring} strokeWidth={1.5} />);

export function GlowDot({ cx, cy, fill, ring, pulse = false }) {
  if (cx == null || cy == null) return null;
  return (
    <g>
      <rect x={cx - 7.5} y={cy - 7.5} width={15} height={15} rx={4.2} fill={fill} opacity={0.22} className={pulse ? "chart-pulse" : undefined} />
      <rect x={cx - 4.5} y={cy - 4.5} width={9} height={9} rx={2.5} fill={fill} stroke={ring} strokeWidth={2} />
    </g>
  );
}

// Legend that doubles as the readout: each series' value for the hovered point (or the total).
function ChartKey({ series, colors, values }) {
  return (
    <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
      {series.map((s, i) => (
        <div key={s.key} className="flex items-center gap-1.5">
          {s.dashed
            ? <span aria-hidden className="w-3 border-t-2 border-dashed" style={{ borderColor: colors[i] }} />
            : <span aria-hidden className="size-2 swatch" style={{ background: colors[i] }} />}
          <dt>{s.label}</dt>
          {values && values[i] != null && <dd className="text-foreground font-medium tabular-nums">{money0(values[i])}</dd>}
        </div>
      ))}
    </dl>
  );
}

// Big figure + change chip. Re-keyed on hover so the number fades in each time it changes.
export function Headline({ label, value, change, changeLabel, hoverKey, format = money0, changeFormat, lowerIsBetter = false }) {
  const fmtChange = changeFormat ?? format;
  return (
    <div className="flex flex-col gap-0.5 min-w-0">
      <span className="text-sm text-muted truncate">{label}</span>
      <div className="flex items-center gap-2 flex-wrap">
        <span key={hoverKey} className="chart-figure figure">{value == null ? "—" : <Rolling>{format(value)}</Rolling>}</span>
        {change != null && Math.round(change) !== 0 && (
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${(change > 0) !== lowerIsBetter
            ? "text-success bg-[color-mix(in_oklab,var(--success)_14%,transparent)]" : "text-danger bg-[color-mix(in_oklab,var(--danger)_14%,transparent)]"}`}>
            {change > 0 ? "+" : "−"}{fmtChange(Math.abs(change))}
          </span>
        )}
      </div>
      {changeLabel && <span className="text-xs text-muted">{changeLabel}</span>}
    </div>
  );
}

// Line/area chart over dated points. series: [{key, label, color, dashed?}], data: [{date, [key]: number}]
// headline: a title (e.g. "Net worth") turns on the big figure; markLast rings the latest real point.
export function TrendChart({ data, series, height = 240, xFormat = dateLabel, markLast = false, headline, format = money0, changeFormat, lowerIsBetter = false }) {
  const resolved = useResolvedColors([...series.map((s) => s.color), "var(--color-surface)"]);
  const colors = resolved.slice(0, series.length);
  const surface = resolved[series.length];
  const gid = useId().replace(/:/g, "");
  const [hover, setHover] = useState(null);
  const main = series[0].key;
  const real = data.filter((d) => d[main] != null);
  const first = real[0];
  const last = real.at(-1); // latest real point, not a projection
  const point = hover != null ? data[hover] : null;
  // on a future point there's no real value, so show the first series that has one (e.g. Projected)
  const shownIdx = point ? Math.max(0, series.findIndex((s) => point[s.key] != null)) : 0;
  const shown = point ? point[series[shownIdx].key] : last?.[main];
  const change = first && shown != null && (point || real.length > 1) ? shown - first[main] : null;

  return (
    <div className="flex flex-col gap-4">
      {headline ? (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <Headline hoverKey={hover ?? "now"} value={shown} change={change} format={format} changeFormat={changeFormat} lowerIsBetter={lowerIsBetter}
            label={point ? `${xFormat(point.date)}${shownIdx ? ` · ${series[shownIdx].label}` : ""}` : headline}
            changeLabel={first && change != null && Math.round(change) !== 0 ? `since ${xFormat(first.date)}` : undefined} />
          {series.length > 1 && <ChartKey series={series} colors={colors} values={point ? series.map((s) => point[s.key]) : null} />}
        </div>
      ) : series.length > 1 && <ChartKey series={series} colors={colors} />}
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
          onMouseMove={hoverIndex(setHover)} onMouseLeave={() => setHover(null)}>
          <defs>
            {series.map((s, i) => (
              <linearGradient key={s.key} id={`${gid}-${i}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={colors[i]} stopOpacity={headline ? 0.35 : 0.22} />
                <stop offset="100%" stopColor={colors[i]} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <XAxis dataKey="date" tick={axis} tickFormatter={xFormat} tickLine={false} axisLine={false} minTickGap={32} tickMargin={10} />
          <YAxis tick={axis} tickFormatter={format} tickLine={false} axisLine={false} width={64} tickCount={4} />
          {headline
            ? <Tooltip content={() => null} cursor={cursorLine} />
            : <Tooltip {...tooltipStyle} cursor={cursorLine} labelFormatter={xFormat} formatter={(v, n) => [format(v), n]} />}
          {series.map((s, i) => (
            <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={colors[i]}
              fill={s.dashed ? "none" : `url(#${gid}-${i})`} strokeDasharray={s.dashed ? "5 5" : undefined}
              fillOpacity={1} strokeWidth={s.dashed ? 2 : 2.5} connectNulls
              isAnimationActive animationDuration={450}
              dot={!s.dashed && data.length < 3 ? { r: 3, fill: colors[i], strokeWidth: 0 } : false}
              activeDot={<GlowDot fill={colors[i]} ring={surface} />} />
          ))}
          {markLast && last && hover == null && (
            <ReferenceDot x={last.date} y={last[main]} r={0} shape={<GlowDot fill={colors[0]} ring={surface} />} />
          )}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

// Grouped bars per month. Hovering a month dims the others and the key above shows that month's figures;
// otherwise the key shows totals for the whole range.
export function BarsChart({ data, series, height = 240, xKey = "label" }) {
  const colors = useResolvedColors(series.map((s) => s.color));
  const [hover, setHover] = useState(null);
  const point = hover != null ? data[hover] : null;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span key={hover ?? "all"} className="chart-figure text-sm font-medium">{point ? point[xKey] : `All ${data.length} months`}</span>
        <ChartKey series={series} colors={colors}
          values={series.map((s) => (point ? point[s.key] : data.reduce((t, d) => t + (Number(d[s.key]) || 0), 0)))} />
      </div>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={4} barCategoryGap="28%"
          onMouseMove={hoverIndex(setHover)} onMouseLeave={() => setHover(null)}>
          <XAxis dataKey={xKey} tick={axis} tickLine={false} axisLine={false} tickMargin={10} />
          <YAxis tick={axis} tickFormatter={money0} tickLine={false} axisLine={false} width={64} tickCount={4} />
          <Tooltip content={() => null} cursor={false} />
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} fill={colors[i]} radius={[6, 6, 6, 6]} maxBarSize={18}
              isAnimationActive animationDuration={450}>
              {data.map((_, j) => <Cell key={j} fillOpacity={hover == null || hover === j ? 1 : 0.3} />)}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// Bars that fill a pale track, like BoardUI's "Earned so far" card. The track is the budget for the month
// (planned, or income) and the bar is what actually went, so each month reads as "how full it got".
// Over-budget months go red. Hovering a month swaps the headline to it and dims the rest.
export function TrackBars({ data, valueKey, trackKey, title, valueLabel, trackLabel, height = 240, xKey = "label" }) {
  const [fill, track, over] = useResolvedColors(["var(--color-accent)", "var(--color-default)", "var(--color-danger)"]);
  const [hover, setHover] = useState(null);
  const point = hover != null ? data[hover] : null;
  const total = (k) => data.reduce((t, d) => t + (Number(d[k]) || 0), 0);
  const value = point ? point[valueKey] : total(valueKey);
  const of = point ? point[trackKey] : total(trackKey);
  const share = of > 0 ? value / of : null;
  // the bar sits exactly on its track: same fixed width, and a gap of minus that width
  const size = typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches ? 12 : data.length > 8 ? 26 : 34;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="text-sm text-muted">{point ? point[xKey] : title}</span>
          <div className="flex items-center gap-2 flex-wrap">
            <span key={hover ?? "all"} className="chart-figure figure"><Amount>{money0(value)}</Amount></span>
            {share != null && (
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${share > 1
                ? "text-danger bg-[color-mix(in_oklab,var(--danger)_14%,transparent)]" : "text-success bg-[color-mix(in_oklab,var(--success)_14%,transparent)]"}`}>
                {Math.round(share * 100)}% of {trackLabel.toLowerCase()}
              </span>
            )}
          </div>
          <span className="text-xs text-muted tabular-nums">{money0(of)} {trackLabel.toLowerCase()}</span>
        </div>
        <dl className="flex items-center gap-4 text-xs text-muted">
          <div className="flex items-center gap-1.5"><span aria-hidden className="size-2 swatch" style={{ background: fill }} /><dt>{valueLabel}</dt></div>
          <div className="flex items-center gap-1.5"><span aria-hidden className="size-2 swatch" style={{ background: track }} /><dt>{trackLabel}</dt></div>
        </dl>
      </div>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barGap={-size} barSize={size}
          onMouseMove={hoverIndex(setHover)} onMouseLeave={() => setHover(null)}>
          <XAxis dataKey={xKey} tick={axis} tickLine={false} axisLine={false} tickMargin={10} />
          <YAxis tick={axis} tickFormatter={money0} tickLine={false} axisLine={false} width={64} tickCount={4} />
          <Tooltip content={() => null} cursor={false} />
          <Bar dataKey={trackKey} fill={track} radius={size / 2} isAnimationActive={false} />
          <Bar dataKey={valueKey} radius={size / 2} isAnimationActive animationDuration={500}>
            {data.map((d, j) => (
              <Cell key={j} fill={Number(d[valueKey]) > Number(d[trackKey]) ? over : fill}
                fillOpacity={hover == null || hover === j ? 1 : 0.3} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ---- BoardUI-style breakdowns ----

// Donut with the total in the middle. Hovering a slice (or its legend row) puts that slice in the middle instead.
// data: [{ label, value, color }]
export function DonutChart({ data, title = "Total", size = 200 }) {
  const colors = useResolvedColors(data.map((d) => d.color));
  const [surface] = useResolvedColors(["var(--color-surface)"]);
  const [hover, setHover] = useState(null);
  const total = data.reduce((t, d) => t + d.value, 0);
  const shown = hover != null ? data[hover] : null;
  return (
    // donut beside its key only when the card is wide enough for both, otherwise above it
    <div className="@container">
    <div className="flex flex-col @lg:flex-row items-center gap-6">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <PieChart width={size} height={size}>
          <Pie data={data} dataKey="value" nameKey="label" innerRadius={size * 0.34} outerRadius={size * 0.48} paddingAngle={2.5}
            cornerRadius={6} stroke={surface} strokeWidth={2} isAnimationActive animationDuration={500}
            onMouseEnter={(_, i) => setHover(i)} onMouseLeave={() => setHover(null)}>
            {data.map((d, i) => <Cell key={d.label} fill={colors[i]} fillOpacity={hover == null || hover === i ? 1 : 0.3} />)}
          </Pie>
        </PieChart>
        <div className="absolute inset-0 grid place-items-center pointer-events-none text-center">
          <div key={hover ?? "all"} className="chart-figure flex flex-col">
            <span className="text-xs text-muted">{shown ? shown.label : title}</span>
            <span className="text-xl font-medium tabular-nums">{money0(shown ? shown.value : total)}</span>
            {shown && total > 0 && <span className="text-xs text-muted tabular-nums">{Math.round((shown.value / total) * 100)}%</span>}
          </div>
        </div>
      </div>
      <ul className="flex flex-col gap-1 w-full min-w-0">
        {data.map((d, i) => (
          <li key={d.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
            className={`flex items-center gap-2 rounded-xl px-2 py-1.5 text-sm transition-opacity ${hover != null && hover !== i ? "opacity-40" : ""}`}>
            <span aria-hidden className="size-2.5 swatch shrink-0" style={{ background: colors[i] }} />
            <span className="flex-1 truncate">{d.label}</span>
            <span className={`tabular-nums ${d.warn ? "text-warning" : "text-muted"}`}>{total > 0 ? Math.round((d.value / total) * 100) : 0}%</span>
            {data.some((x) => x.note) && <span className="tabular-nums text-xs text-muted w-14">{d.note}</span>}
            <span className="tabular-nums w-20 text-right">{money0(d.value)}</span>
          </li>
        ))}
      </ul>
    </div>
    </div>
  );
}

// Ranked rows with a share bar behind each label (BoardUI's bar list). items: [{ label, value, color?, note? }]
// paged: show a page at a time with ‹ ›. On wide screens the page holds as many rows as fit the space the card
// is given (so it lines up with the cards beside it); on narrow screens it's 8 rows.
const BAR_ROW = 42; // one row (36px) plus the gap
export function BarList({ items, limit = 8, paged = false }) {
  const [all, setAll] = useState(false);
  const [page, setPage] = useState(0);
  const [fit, setFit] = useState(null); // rows that fit, wide screens only
  const [box, setBox] = useState(null);
  useEffect(() => {
    if (!paged || !box) return;
    const wide = window.matchMedia("(min-width: 1024px)");
    const measure = () => setFit(wide.matches ? Math.max(4, Math.floor((box.clientHeight + 6) / BAR_ROW)) : null);
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    wide.addEventListener("change", measure);
    measure();
    return () => { ro.disconnect(); wide.removeEventListener("change", measure); };
  }, [paged, box]);
  const max = Math.max(...items.map((i) => i.value), 0);
  const per = paged ? fit ?? 8 : items.length;
  const pages = Math.max(1, Math.ceil(items.length / per));
  const p = Math.min(page, pages - 1);
  const shown = paged ? items.slice(p * per, (p + 1) * per) : all ? items : items.slice(0, limit);
  const rows = shown.map((it, i) => (
    <div key={`${it.label}-${i}`} className="relative flex items-center justify-between gap-3 px-3 py-2 text-sm shrink-0">
      <span aria-hidden className="absolute inset-y-0 left-0 rounded-xl bg-default transition-[width] duration-500"
        style={{ width: `${max ? Math.max(4, (it.value / max) * 100) : 0}%` }} />
      <span className="relative truncate flex items-center gap-2">{it.color && <Dot color={it.color} />}{it.label}{it.note && <span className="text-xs text-muted"> · {it.note}</span>}</span>
      <span className="relative tabular-nums font-medium">{money0(it.value)}</span>
    </div>
  ));
  if (paged) return (
    <div className="flex flex-col gap-3 flex-1 min-h-0">
      {/* on wide screens the rows sit in a box that takes whatever height the card has, and don't push it taller */}
      <div ref={setBox} className={fit ? "relative flex-1 min-h-[220px]" : ""}>
        <div className={`flex flex-col gap-1.5 ${fit ? "absolute inset-0 overflow-hidden" : ""}`}>{rows}</div>
      </div>
      {items.length > per && (
        <div className="flex items-center justify-between text-xs text-muted">
          <span className="tabular-nums">{p * per + 1}–{Math.min(items.length, (p + 1) * per)} of {items.length}</span>
          <span className="flex gap-1">
            <Button isIconOnly size="sm" variant="ghost" aria-label="Previous page" isDisabled={p === 0} onPress={() => setPage(p - 1)}>
              <ChevronLeft className="size-4" />
            </Button>
            <Button isIconOnly size="sm" variant="ghost" aria-label="Next page" isDisabled={p >= pages - 1} onPress={() => setPage(p + 1)}>
              <ChevronRight className="size-4" />
            </Button>
          </span>
        </div>
      )}
    </div>
  );
  return (
    <div className="flex flex-col gap-1.5">
      {rows}
      {items.length > limit && (
        <button type="button" onClick={() => setAll(!all)}
          className="self-center mt-1 rounded-full px-3 py-1 text-xs text-muted bg-default/60 hover:text-foreground">
          {all ? "Show fewer" : `Show all ${items.length}`}
        </button>
      )}
    </div>
  );
}

// Flow funnel (after BoardUI's funnel chart): one column per stage, the band narrowing as money is taken out,
// curved tapers between columns, a pill on each taper with what went, and value + name under every column.
// stages: [{ label, value, drop?, dropLabel?, color? }]. Each stage keeps its own colour across its column and
// blends into the next through the curve. Values below zero draw as nothing and show in red.
const FUNNEL_COLORS = ["#3fb68b", "#5b8def", "#ec6a9c", "#f2894b", "#a77bf3", "#2bb3c0"];
export function FunnelChart({ stages }) {
  const fills = useResolvedColors(stages.map((s, i) => s.color || FUNNEL_COLORS[i % FUNNEL_COLORS.length]));
  const gid = useId().replace(/:/g, "");
  const n = stages.length;
  const max = Math.max(...stages.map((s) => s.value), 1);
  const h = stages.map((s) => Math.max(3, (Math.max(0, s.value) / max) * 92));
  const x0 = (i) => i * 100 + (i === 0 ? 0 : 28);
  const x1 = (i) => i * 100 + (i === n - 1 ? 100 : 72);
  const top = (i) => 50 - h[i] / 2, bot = (i) => 50 + h[i] / 2;
  let d = `M ${x0(0)} ${top(0)} H ${x1(0)}`;
  for (let i = 1; i < n; i++) d += ` C ${x1(i - 1) + 28} ${top(i - 1)}, ${x0(i) - 28} ${top(i)}, ${x0(i)} ${top(i)} H ${x1(i)}`;
  d += ` V ${bot(n - 1)} H ${x0(n - 1)}`;
  for (let i = n - 1; i > 0; i--) d += ` C ${x0(i) - 28} ${bot(i)}, ${x1(i - 1) + 28} ${bot(i - 1)}, ${x1(i - 1)} ${bot(i - 1)} H ${x0(i - 1)}`;
  d += " Z";
  return (
    <div className="flex flex-col gap-3">
      <div className="relative h-36 sm:h-44">
        <svg viewBox={`0 0 ${n * 100} 100`} preserveAspectRatio="none" className="absolute inset-0 w-full h-full" aria-hidden>
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="1" y2="0">
              {stages.flatMap((_, i) => [
                <stop key={`${i}a`} offset={`${(x0(i) / (n * 100)) * 100}%`} stopColor={fills[i]} stopOpacity={0.85} />,
                <stop key={`${i}b`} offset={`${(x1(i) / (n * 100)) * 100}%`} stopColor={fills[i]} stopOpacity={0.85} />,
              ])}
            </linearGradient>
          </defs>
          {stages.slice(1).map((_, i) => (
            <line key={i} x1={(i + 1) * 100} x2={(i + 1) * 100} y1="0" y2="100" stroke="var(--color-border)" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
          ))}
          <path d={d} fill={`url(#${gid})`} className="funnel-in" />
        </svg>
        {stages.slice(1).map((s, i) => s.drop > 0.5 && (
          <span key={s.label} className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium tabular-nums shadow-[var(--surface-shadow)] whitespace-nowrap border"
            style={{ left: `${((i + 1) / n) * 100}%`, borderColor: `color-mix(in oklab, ${fills[i + 1]} 45%, transparent)` }} title={s.dropLabel}>
            −{money0(s.drop)}
          </span>
        ))}
      </div>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        {stages.map((s, i) => (
          <div key={s.label} className="flex flex-col min-w-0">
            <span className={`text-sm sm:text-base font-medium tabular-nums ${s.value < 0 ? "text-danger" : ""}`}>{s.value < 0 ? "−" : ""}{money0(Math.abs(s.value))}</span>
            <span className="text-xs text-muted leading-tight flex items-start gap-1.5">
              <span aria-hidden className="size-2 swatch shrink-0 mt-[3px]" style={{ background: fills[i] }} />{s.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

import { PALETTE, potColor } from "./calc.js";

export function Dot({ color, className = "size-2" }) {
  return <span aria-hidden className={`${className} swatch shrink-0 inline-block`} style={{ background: color }} />;
}

// A pot's colour, falling back to one picked from its position so unpicked pots still differ.
export function usePotColor() {
  const { db } = useData();
  return (pot) => potColor(pot, db.pots.findIndex((p) => p.id === pot?.id));
}

// Swatch picker that posts its value with the surrounding form.
export function ColorField({ label, name, defaultValue, onChange, colors = PALETTE }) {
  const [value, setValue] = useState(defaultValue || colors[0].id);
  const pick = (id) => { setValue(id); onChange?.(id); };
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium mb-2">{label}</legend>
      {name && <input type="hidden" name={name} value={value} />}
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
        {colors.map((c) => (
          <button key={c.id} type="button" role="radio" aria-checked={value === c.id} aria-label={c.label} title={c.label}
            onClick={() => pick(c.id)}
            className={`size-8 swatch transition-[box-shadow] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
              value === c.id ? "shadow-[0_0_0_2px_var(--surface),0_0_0_4px_var(--foreground)]" : ""}`}
            style={{ background: c.hex }} />
        ))}
      </div>
    </fieldset>
  );
}

// ---- sorting & filtering shared by every table ----

// State remembered per table on this device (sort order, filter). Falls back silently if storage is blocked.
export function useRemembered(key, initial) {
  const [value, setValue] = useState(() => {
    try { const v = localStorage.getItem(`table:${key}`); return v ? { ...initial, ...JSON.parse(v) } : initial; } catch { return initial; }
  });
  const set = (v) => { setValue(v); try { localStorage.setItem(`table:${key}`, JSON.stringify(v)); } catch { /* ignore */ } };
  return [value, set];
}

// Sort rows by sort.column using getters[column](row). Strings compare naturally, numbers numerically.
export function sortRows(rows, sort, getters) {
  const get = getters[sort.column];
  if (!get) return rows;
  const dir = sort.direction === "descending" ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = get(a), y = get(b);
    const cmp = typeof x === "number" && typeof y === "number" ? x - y : String(x ?? "").localeCompare(String(y ?? ""), "en", { numeric: true });
    return cmp * dir;
  });
}

// Clicking the active column flips direction; a new column starts ascending (or descending for money).
export function nextSort(sort, column, firstDirection = "ascending") {
  if (sort.column === column) return { column, direction: sort.direction === "ascending" ? "descending" : "ascending" };
  return { column, direction: firstDirection };
}

// Sortable header for our own (non-HeroUI) grids. Same look as HeroUI's SortableColumnHeader.
export function SortHeader({ sort, column, onSort, children, align = "left", firstDirection }) {
  const active = sort.column === column;
  return (
    <span role="columnheader" aria-sort={active ? sort.direction : "none"} className={align === "right" ? "text-right" : ""}>
      <button type="button" onClick={() => onSort(nextSort(sort, column, firstDirection))}
        className={`inline-flex items-center gap-1 rounded hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-focus ${
          active ? "text-foreground" : ""} ${align === "right" ? "flex-row-reverse" : ""}`}>
        {children}
        <svg viewBox="0 0 12 12" className={`size-3 transition-[transform,opacity] ${active ? "opacity-100" : "opacity-0"} ${
          active && sort.direction === "descending" ? "rotate-180" : ""}`} aria-hidden fill="none">
          <path d="M3 7.5 6 4.5l3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </span>
  );
}

// Segmented filter, e.g. To buy / Bought / All.
// The one switcher: filters, whose money, 50/50 or by income, appearance choices. options: [id, text, count, name, tooltip]
export function FilterTabs({ label, value, onChange, options, className = "" }) {
  // the highlight is one block that slides to the picked button (.segments::before), placed from the button's own size
  const box = useRef(null);
  useLayoutEffect(() => {
    const el = box.current;
    const place = () => {
      const b = el.querySelector('[aria-checked="true"]');
      el.style.setProperty("--thumb", b ? `${b.offsetLeft}px ${b.offsetTop}px` : "0px 0px");
      el.style.setProperty("--thumb-w", `${b?.offsetWidth ?? 0}px`);
      el.style.setProperty("--thumb-h", `${b?.offsetHeight ?? 0}px`);
    };
    place();
    const ready = requestAnimationFrame(() => { el.dataset.ready = ""; }); // no sliding in from the corner on first show
    const watch = new ResizeObserver(place);
    watch.observe(el);
    return () => { cancelAnimationFrame(ready); watch.disconnect(); };
  });
  // when it's too wide for the screen, bring the picked one into view (only sideways, the page stays put)
  useEffect(() => {
    const el = box.current, b = el.querySelector('[aria-checked="true"]');
    if (b && el.scrollWidth > el.clientWidth) el.scrollTo({ left: b.offsetLeft - (el.clientWidth - b.offsetWidth) / 2, behavior: el.dataset.ready === "" ? "smooth" : "auto" });
  }, [value]);
  return (
    <div ref={box} className={`segments ${className}`} role="radiogroup" aria-label={label}>
      {options.map(([id, text, count, name, title]) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)} aria-label={name} title={title}>
          {text}{count != null && <span className="ml-1.5 tabular-nums text-muted">{count}</span>}
        </button>
      ))}
    </div>
  );
}

import { Table } from "@heroui/react";

// Read-only sortable table on HeroUI's Table. columns: [{ id, label, sortable, align, hideOnMobile }].
// Rows open with a click or Enter via onRowAction.
export function DataTable({ label, columns, rows, sort, onSort, renderCell, onRowAction, rowClassName, empty = "Nothing here" }) {
  const hide = (c) => (c.hideOnMobile ? "hidden sm:table-cell" : "");
  const align = (c) => (c.align === "right" ? "text-right" : "");
  return (
    <Table variant="secondary">
      <Table.ScrollContainer>
        <Table.Content aria-label={label} sortDescriptor={sort} onSortChange={onSort}
          onRowAction={onRowAction ? (key) => onRowAction(rows.find((r) => r.id === key)) : undefined}>
          <Table.Header>
            {columns.map((c, i) => (
              <Table.Column key={c.id} id={c.id} allowsSorting={c.sortable !== false} isRowHeader={i === 0} className={`${hide(c)} ${align(c)}`}>
                {({ sortDirection }) => c.sortable === false ? c.label : (
                  <Table.SortableColumnHeader sortDirection={sortDirection} className={c.align === "right" ? "justify-end" : ""}>
                    {c.label}
                  </Table.SortableColumnHeader>
                )}
              </Table.Column>
            ))}
          </Table.Header>
          <Table.Body renderEmptyState={() => <p className="text-sm text-muted py-6 text-center">{empty}</p>}>
            {rows.map((r) => (
              <Table.Row key={r.id} id={r.id} className={`${onRowAction ? "cursor-pointer" : ""} ${rowClassName?.(r) ?? ""}`}>
                {columns.map((c) => <Table.Cell key={c.id} className={`${hide(c)} ${align(c)}`}>{renderCell(r, c.id)}</Table.Cell>)}
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Content>
      </Table.ScrollContainer>
    </Table>
  );
}

// Everyone / person tabs for a page. Same setting as "Showing" in the top bar, so they stay in step.
export function PersonTabs({ label = "Whose money", compact = false }) {
  const { owner, setOwner, people, ownerColor } = useData();
  if (compact) { // phone top bar: one button that opens a menu, so the page title keeps its room
    const cur = owner === "a" || owner === "b" ? owner : "all";
    const opts = [["all", "Everyone"], ["a", people.a], ["b", people.b]];
    return (
      <Dropdown>
        <Button size="sm" variant="secondary" aria-label={`${label}: ${opts.find((o) => o[0] === cur)[1]}`} className="gap-1.5">
          {cur === "all" ? <span className="flex -space-x-0.5"><Dot color={ownerColor("a")} /><Dot color={ownerColor("b")} /></span> : <Dot color={ownerColor(cur)} />}
          <span className="max-w-24 truncate">{opts.find((o) => o[0] === cur)[1]}</span>
          <ChevronDown className="size-3.5 text-muted" />
        </Button>
        <Dropdown.Popover placement="bottom end">
          <Dropdown.Menu aria-label={label} selectionMode="single" selectedKeys={[cur]} onAction={(k) => setOwner(k)}>
            {opts.map(([k, name]) => (
              <Dropdown.Item key={k} id={k} textValue={name}>
                {k === "all" ? <span className="flex -space-x-0.5"><Dot color={ownerColor("a")} /><Dot color={ownerColor("b")} /></span> : <Dot color={ownerColor(k)} />}
                <Label>{name}</Label>
              </Dropdown.Item>
            ))}
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown>
    );
  }
  const person = (k) => [k, <span key={k} className="inline-flex items-center gap-1.5"><Dot color={ownerColor(k)} />{people[k]}</span>, null, people[k]];
  return <FilterTabs label={label} value={owner === "a" || owner === "b" ? owner : "all"} onChange={setOwner}
    options={[["all", "Everyone", null, "Everyone"], person("a"), person("b")]} />;
}

// ---- private lists & pots ----
// `await requestUnlock({ table, id, owner })` asks for that item's password; resolves true once unlocked.
let openUnlock = null;
export const requestUnlock = (item) => (openUnlock ? new Promise((resolve) => openUnlock({ ...item, resolve })) : Promise.resolve(false));

export function UnlockHost() {
  const { unlock } = useData();
  const [req, setReq] = useState(null);
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { openUnlock = (r) => { setPw(""); setErr(""); setReq(r); }; return () => { openUnlock = null; }; }, []);
  const close = (ok) => { req?.resolve(ok); setReq(null); };
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await unlock(req.table, req.id, pw); close(true); } catch (x) { setErr(x.message); setPw(""); } finally { setBusy(false); }
  };
  return (
    <Modal>
      <Modal.Backdrop isOpen={!!req} onOpenChange={(o) => !o && close(false)}>
        <Modal.Container>
          <Modal.Dialog className="sm:max-w-sm">
            <Modal.CloseTrigger />
            <Modal.Header><Modal.Heading>Private {req?.table === "pots" ? "pot" : "list"}</Modal.Heading></Modal.Header>
            <Modal.Body>
              <form id="unlock-form" onSubmit={submit} className="flex flex-col gap-2">
                <Input aria-label="Password" placeholder="Password" type="password" autoComplete="off" autoFocus
                  value={pw} onChange={(e) => setPw(e.target.value)} />
                {err && <p className="text-sm text-danger">{err}</p>}
                <p className="text-xs text-muted">Stays open on this device until you close the tab or press Lock</p>
              </form>
            </Modal.Body>
            <Modal.Footer>
              <Button variant="secondary" onPress={() => close(false)}>Cancel</Button>
              <Button type="submit" form="unlock-form" isPending={busy} isDisabled={!pw}>Unlock</Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

// What everyone else sees: a blurred card with only whose it is.
export function LockedCard({ item, kind = "list", className = "" }) {
  const { people, ownerColor } = useData();
  const whose = people[item.owner];
  return (
    <Card className={`p-5 relative overflow-hidden ${className}`}>
      <div aria-hidden className="blur-md select-none pointer-events-none flex flex-col gap-3 opacity-60">
        <p className="text-[15px] font-medium">Something private here</p>
        <p className="figure"><Amount>{money0(0)}</Amount></p>
        <div className="h-1.5 rounded-full bg-default"><div className="h-full w-2/3 rounded-full" style={{ background: ownerColor(item.owner) }} /></div>
      </div>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center p-4">
        <Lock className="size-5 text-muted" aria-hidden />
        <p className="text-sm font-medium flex items-center gap-1.5">{whose && <Dot color={ownerColor(item.owner)} />}Private {kind}{whose && ` · ${whose}`}</p>
        <Button size="sm" variant="secondary" onPress={() => requestUnlock({ table: kind === "pot" ? "pots" : "lists", id: item.id, owner: item.owner })}>Unlock</Button>
      </div>
    </Card>
  );
}

// "Private" + password, for a list or pot form. New: tick and choose a password. Existing private: optionally change it,
// or untick to make it visible to everyone again.
export function PrivateField({ editing }) {
  const id = useId();
  const [on, setOn] = useState(!!editing.private);
  return (
    <div className="flex flex-col gap-2 rounded-md bg-default px-3 py-2.5">
      <label htmlFor={id} className="flex items-start gap-3 text-sm">
        <input id={id} type="checkbox" name="private" checked={on} onChange={(e) => setOn(e.target.checked)} className="size-4 mt-0.5 accent-[var(--accent)]" />
        <span><span className="font-medium">Private</span>
          <span className="block text-xs text-muted">Hidden behind a password, so only people who know it can see the name, amounts and contents. Good for presents</span></span>
      </label>
      {on && (
        <Input name="password" type="password" autoComplete="new-password" aria-label="Password"
          placeholder={editing.private ? "New password (leave blank to keep it)" : "Choose a password (6+ characters)"}
          minLength={editing.private ? undefined : 6} required={!editing.private} />
      )}
    </div>
  );
}

// Form values -> what to send: private true/false, and the password only if one was typed.
export function privateValues(v) {
  const out = { ...v, private: v.private === "on" };
  if (!out.private || !v.password) delete out.password;
  return out;
}

// Lock an open private list or pot again.
export function LockButton({ itemKey }) {
  const { lockItem } = useData();
  return (
    <Button size="sm" variant="ghost" onPress={() => lockItem(itemKey)} aria-label="Lock this again">
      <Lock className="size-4" />Lock
    </Button>
  );
}

// How the app looks on this device: light/dark/system, a base colour, high contrast, density, and whether amounts are hidden.
// Applied to <html> as the light/dark class plus data attributes (see index.css). Older installs saved
// only the mode, under HeroUI's "heroui-theme" key, so that's read as the starting mode.
export const LOOK_EVENT = "look";
const readLook = () => {
  let saved = {};
  let mode = "system";
  try { saved = JSON.parse(localStorage.getItem("look") || "{}"); mode = localStorage.getItem("heroui-theme") || mode; } catch { /* private mode */ }
  // before v3 there were several styles and an accent: the accent becomes the base colour (blue was navy's)
  if (!(saved.v >= 3)) {
    const { accent, style } = saved;
    const base = !accent || accent === "blue" || (accent === "tangerine" && !(saved.v >= 2)) ? "navy" : accent;
    saved = { mode: saved.mode ?? mode, density: saved.density ?? "comfy", base, contrast: style === "contrast" };
  }
  return { mode, base: "navy", contrast: false, density: "comfy", hide: false, ...saved, v: 3 };
};
const prefersDark = () => window.matchMedia?.("(prefers-color-scheme: dark)").matches;
export function applyLook(look = readLook()) {
  const theme = look.mode === "system" ? (prefersDark() ? "dark" : "light") : look.mode;
  const html = document.documentElement;
  html.dataset.switching = ""; // no fading while the colours change, or slow cards stay white on a dark page for a moment
  html.classList.remove("light", "dark");
  html.classList.add(theme);
  Object.assign(html.dataset, { theme, base: look.base, contrast: look.contrast ? "high" : "normal", density: look.density, hide: look.hide ? "on" : "off" });
  hideMoney(look.hide);
  // the phone's status bar matches the page
  const page = getComputedStyle(html).getPropertyValue("--background");
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.content = page; });
  requestAnimationFrame(() => requestAnimationFrame(() => { delete html.dataset.switching; }));
  return theme;
}
export function setLook(patch) {
  const next = { ...readLook(), ...patch };
  try { localStorage.setItem("look", JSON.stringify(next)); } catch { /* private mode */ }
  applyLook(next);
  window.dispatchEvent(new Event(LOOK_EVENT));
}
export function useLook() {
  const [look, set] = useState(readLook);
  useEffect(() => {
    const sync = () => set(readLook());
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    window.addEventListener(LOOK_EVENT, sync);
    media?.addEventListener("change", sync);
    return () => { window.removeEventListener(LOOK_EVENT, sync); media?.removeEventListener("change", sync); };
  }, []);
  return { ...look, dark: look.mode === "dark" || (look.mode === "system" && prefersDark()) };
}
