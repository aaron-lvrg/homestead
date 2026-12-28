import { Button, Dropdown, Label, toast } from "@heroui/react";
import { weeklyPots } from "../../../shared/budget.js";
import { addMonths, dateLabel, daysBetween, isoDate, monthLabel } from "../../../shared/dates.js";
import { money } from "../../../shared/format.js";
import { monthKey, periodRange } from "../../../shared/paydays.js";
import { Dot } from "../../components/Mark.jsx";
import { Section } from "../../components/Section.jsx";
import { useData } from "../../data.jsx";
import { usePotColor } from "../../hooks/usePotColor.js";

// "11 days till payday · 27 Nov"
export function PaydayCountdown() {
  const key = monthKey();
  const today = isoDate();
  const nextPay = (() => { const d = new Date(periodRange(key).end + "T12:00:00"); d.setDate(d.getDate() + 1); return isoDate(d); })();
  const days = Math.max(0, daysBetween(today, nextPay));
  return (
    <p className="text-sm text-muted -mt-4">
      <span className="text-foreground font-medium tabular-nums">{days === 0 ? "Payday today" : `${days} day${days === 1 ? "" : "s"} till payday`}</span>
      {days > 0 && <> · {dateLabel(nextPay)}</>}
    </p>
  );
}

// Last month's weekly money that wasn't all spent: roll it into this month, move it to a pot, or leave it.
export function useLeftovers() {
  const { db, people } = useData();
  const key = monthKey();
  const prev = addMonths(key, -1);
  if (!db.budget_months.some((m) => m.id === key)) return { prev, items: [] }; // start this month first
  const items = weeklyPots(db, prev, undefined, people)
    .map((p) => ({ ...p, lines: p.lines.filter((l) => !l.leftover) }))
    .filter((p) => p.lines.length && p.left > 0.5 && !p.lines.some((l) => l.pot_id)); // what's left of a pot's money is still in the pot
  return { prev, key, items };
}

export function LeftoverActions({ item, prev, monthKeyNow: key }) {
  const { db, create, update } = useData();
  const colorOf = usePotColor();
  const markLine = (l, leftover) => update("budget_lines", l.id, { leftover });
  const mark = (how) => Promise.all(item.lines.map((l) => markLine(l, how)));
  const rollOver = async () => {
    for (const l of item.lines) {
      const share = item.planned > 0 ? (l.planned / item.planned) * item.left : item.left / item.lines.length;
      const amount = Math.round(share * 100) / 100;
      const same = db.budget_lines.find((x) => x.month === key && x.owner === l.owner && x.weekly
        && (l.paid_from?.trim() ? x.paid_from?.trim() === l.paid_from.trim() && x.name === l.name : x.name === l.name));
      if (same) await update("budget_lines", same.id, { planned: Math.round((Number(same.planned) + amount) * 100) / 100 });
      else await create("budget_lines", { month: key, grp: l.grp, name: l.name, owner: l.owner, planned: amount, weekly: true, paid_from: l.paid_from, separate: l.separate });
      await markLine(l, "rolled"); // one at a time, so trying again after a failure doesn't roll any twice
    }
    toast.success(`${money(item.left)} rolled into ${monthLabel(key, true)}'s ${item.name}`);
  };
  const toPot = async (pot) => {
    await create("pot_entries", { pot_id: pot.id, amount: Math.round(item.left * 100) / 100, date: isoDate(), note: `Left over from ${monthLabel(prev, true)} ${item.name}` });
    await mark("pot");
    toast.success(`${money(item.left)} moved to ${pot.name}`);
  };
  const keep = async () => { await mark("kept"); toast(`Left ${item.name}'s ${money(item.left)} as it is`); };
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="secondary" onPress={rollOver}>Roll into {monthLabel(key, true)}</Button>
      {db.pots.some((p) => !p.locked) && (
        <Dropdown>
          <Button size="sm" variant="secondary">Move to a pot</Button>
          <Dropdown.Popover>
            <Dropdown.Menu aria-label="Choose a pot" onAction={(id) => toPot(db.pots.find((p) => p.id === id))}>
              {db.pots.filter((p) => !p.locked).map((p) => (
                <Dropdown.Item key={p.id} id={p.id} textValue={p.name}>
                  <Dot color={colorOf(p)} /><Label>{p.name}</Label>
                </Dropdown.Item>
              ))}
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
      )}
      <Button size="sm" variant="ghost" className="text-muted" onPress={keep}>Leave it</Button>
    </div>
  );
}

export function LeftoverSection() {
  const { prev, key, items } = useLeftovers();
  if (!items.length) return null;
  return (
    <Section title={`Left over from ${monthLabel(prev)}`}>
      <ul className="flex flex-col">
        {items.map((item) => (
          <li key={item.name} className="flex flex-wrap items-center justify-between gap-3 py-3 border-b border-separator last:border-0">
            <span className="text-sm"><span className="font-medium tabular-nums">{money(item.left)}</span> left in {item.name}</span>
            <LeftoverActions item={item} prev={prev} monthKeyNow={key} />
          </li>
        ))}
      </ul>
    </Section>
  );
}
