import { useState } from "react";
import { Plus, TrashBin } from "@gravity-ui/icons";
import { Button, Card, Input, ProgressBar } from "@heroui/react";
import { dateLabel, isoDate } from "../../../shared/dates.js";
import { currencySymbol, money, sum } from "../../../shared/format.js";
import { inPeriod, periodRange, weeksLeft } from "../../../shared/paydays.js";
import { potPace } from "../../../shared/pots.js";
import { Amount } from "../../components/Stat.jsx";
import { Pickable } from "../../components/PickTotal.jsx";
import { useData } from "../../data.jsx";
import { usePotName } from "../../hooks/usePotColor.js";

// Logs a spend, or (in "add" mode) money put into the pot outside the plan, e.g. last month's leftover.
// Added money is stored as a negative spend, so the month's planned budget stays as planned.
function AddSpend({ lineId, monthKey: key }) {
  const { create } = useData();
  const [adding, setAdding] = useState(false);
  const today = isoDate();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(inPeriod(today, key) ? today : periodRange(key).start);
  const submit = (e) => {
    e.preventDefault();
    const n = Number(amount);
    if (!(n > 0)) return;
    create("spends", { line_id: lineId, amount: adding ? -n : n, note: note.trim() || (adding ? "Money added" : ""), date })
      .catch(() => { setAmount(amount); setNote(note); setAdding(adding); });
    setAmount(""); setNote(""); setAdding(false);
    e.currentTarget.querySelector("input")?.focus();
  };
  return (
    // sized by the card, not the window: in a narrow one (two side by side, the Ask panel open) the note gets a row to itself
    <div className="@container flex flex-col gap-1.5">
    <form onSubmit={submit} className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] @md:grid-cols-[6.5rem_minmax(0,1fr)_9.5rem_auto] gap-2 [&_input]:min-w-0 [&_input]:w-full">
      <Input aria-label="Amount" type="number" step="0.01" min="0.01" inputMode="decimal" placeholder={currencySymbol()} required
        value={amount} onChange={(e) => setAmount(e.target.value)} className="tabular-nums" />
      <Input aria-label={adding ? "Where's it from" : "What was it"} placeholder={adding ? "Where's it from? e.g. Left over from October" : "What was it?"}
        value={note} onChange={(e) => setNote(e.target.value)} className="sm:@max-md:order-last sm:@max-md:col-span-full" />
      <Input aria-label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="hidden sm:block @md:block" />
      <Button type="submit" isIconOnly variant={adding ? "primary" : "secondary"} aria-label={adding ? "Add money to pot" : "Add spend"}><Plus className="size-4" /></Button>
    </form>
    <button type="button" onClick={() => setAdding(!adding)} className="self-start text-xs text-muted hover:text-foreground py-2 -my-2">
      {adding ? "Log a spend instead" : "Add money to this pot"}
    </button>
    </div>
  );
}

// One card per pot: lines going into the same pot (person a's Food + person b's Food -> "Food pot") add up.
// Spending so far against an even spread of the budget: are we on pace for the month? Shown as one pill.
function PacePill({ budget, spends, monthKey: key }) {
  const { start, end } = periodRange(key);
  const today = isoDate();
  if (budget <= 0 || today < start) return null;
  const { diff } = potPace({ budget, spends, start, end, today });
  const near = Math.abs(diff) < Math.max(5, budget * 0.03);
  const over = !near && diff < 0;
  const tone = near ? "bg-default text-foreground" : over ? "bg-danger/12 text-danger" : "bg-success/12 text-success";
  const text = near ? "On track" : over ? `${money(-diff)} ahead of pace` : `${money(diff)} under pace`;
  return (
    <span className={`self-start inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium tabular-nums ${tone}`}>
      {today > end ? (over ? "Went over pace" : "Stayed on track") : text}
    </span>
  );
}

export function PotCard({ lines, monthKey: key }) {
  const { db, remove, people, ownerColor } = useData();
  const potName = usePotName();
  const line = lines[0]; // new spends are logged against the first line; the pot shares them out
  const ids = new Set(lines.map((l) => l.id));
  const planned = sum(lines, "planned");
  const mine = db.spends.filter((x) => ids.has(x.line_id));
  const added = -sum(mine.filter((x) => x.amount < 0), "amount"); // money put in on top of the plan
  const spent = sum(mine.filter((x) => x.amount > 0), "amount");
  const budget = planned + added;
  const left = budget - spent;
  const weeks = weeksLeft(key);
  const title = line.paid_from?.trim() || line.name || "Untitled";
  const entries = db.spends.filter((x) => ids.has(x.line_id))
    .sort((a, b) => (b.date + b.created_at).localeCompare(a.date + a.created_at));
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? entries : entries.slice(0, 5);

  return (
    <Card className="p-4 sm:p-6 gap-4 min-w-0">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex flex-col gap-1">
          <p className="text-[15px] font-medium truncate">{title}</p>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            {lines.map((l) => (
              <span key={l.id} className="inline-flex items-center gap-1.5">
                <span aria-hidden className="size-2 swatch" style={{ background: ownerColor(l.owner) }} />
                {l.owner === "joint" ? "Joint" : people[l.owner]} {lines.length > 1 && <span className="tabular-nums">{money(l.planned)}</span>}
              </span>
            ))}
            {line.pot_id && <span>From {potName(line.pot_id)}</span>}
          </span>
        </div>
        <div className="text-right">
          <p className={`figure whitespace-nowrap ${left < 0 ? "text-danger" : ""}`}><Pickable id={`left:${line.id}`} name={`${title}, ${left < 0 ? "over" : "left"}`} amount={Math.abs(left)}><Amount>{money(Math.abs(left))}</Amount></Pickable></p>
          <p className="text-xs text-muted mt-1">{left < 0 ? "over" : "left"} of {money(budget)}</p>
          {added > 0 && <p className="text-xs text-muted">{money(planned)} + {money(added)} added</p>}
        </div>
      </div>

      <ProgressBar aria-label={`${title} spent`} value={budget > 0 ? Math.min(100, (spent / budget) * 100) : 0}
        color={left < 0 ? "danger" : "accent"} size="sm">
        <ProgressBar.Track><ProgressBar.Fill /></ProgressBar.Track>
      </ProgressBar>

      <PacePill budget={budget} spends={mine} monthKey={key} />

      {left > 0 && weeks > 0 && (
        <p className="text-sm">
          About <span className="font-medium tabular-nums">{money(left / weeks)}</span> a week for the {weeks === 1 ? "last week" : `${weeks} weeks left`}
        </p>
      )}
      {left < 0 && <p className="text-sm text-danger">{money(-left)} over. Maybe take it from Wants or a pot</p>}

      <AddSpend lineId={line.id} monthKey={key} />

      {entries.length > 0 && (
        <ul className="flex flex-col text-sm">
          {shown.map((e) => (
            <li key={e.id} className="group flex items-center justify-between gap-3 py-1.5 border-b border-separator last:border-0">
              <span className="min-w-0 truncate">
                <span className="tabular-nums text-xs text-muted mr-2">{dateLabel(e.date)}</span>{e.note || "Spend"}
              </span>
              <span className="flex items-center gap-1">
                <Pickable id={`spend:${e.id}`} name={e.note || title} amount={Number(e.amount)} className={e.amount < 0 ? "text-success" : ""}>{e.amount < 0 ? `+${money(-e.amount)}` : money(e.amount)}</Pickable>
                <Button isIconOnly size="sm" variant="ghost" aria-label={`Remove ${e.note || "spend"} ${money(e.amount)}`}
                  className="text-muted sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                  onPress={() => remove("spends", e.id, `${e.note || "spend"}, ${money(Math.abs(e.amount))}`)}><TrashBin className="size-4" /></Button>
              </span>
            </li>
          ))}
          {entries.length > 5 && (
            <li><button className="text-xs text-muted hover:text-foreground mt-2" onClick={() => setShowAll(!showAll)}>
              {showAll ? "Show fewer" : `Show all ${entries.length}`}
            </button></li>
          )}
        </ul>
      )}
    </Card>
  );
}
