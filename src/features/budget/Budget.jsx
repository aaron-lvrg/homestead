import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, CircleCheck, Plus } from "@gravity-ui/icons";
import { Button, Tabs, toast } from "@heroui/react";
import { billGroup, monthBills, monthTotals } from "../../../shared/budget.js";
import { addMonths, monthLabel } from "../../../shared/dates.js";
import { money, sum } from "../../../shared/format.js";
import { isCalendarMonths, monthKey, periodLabel, periodRange } from "../../../shared/paydays.js";
import { DEFAULT_PAID_FROM } from "../../../shared/split.js";
import { TrackBars } from "../../components/charts/TrackBars.jsx";
import { confirmDelete } from "../../components/ConfirmHost.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";
import { Empty, Section } from "../../components/Section.jsx";
import { Stat } from "../../components/Stat.jsx";
import { Tick } from "../../components/Tick.jsx";
import { useData } from "../../data.jsx";
import { BillForm } from "../bills/Bills.jsx";
import { checkedInThisWeek } from "../checkin/status.js";
import { BillsLine } from "./BillsLine.jsx";
import { Breakdowns } from "./Breakdowns.jsx";
import { GROUPS } from "./groups.js";
import { JointCashFlow } from "./JointCashFlow.jsx";
import { JointPanel } from "./JointPanel.jsx";
import { placeLine } from "./lineOrder.js";
import { SortableLines } from "./SortableLines.jsx";
import { useLineDrag } from "./useLineDrag.js";
import { useShare } from "./useShare.js";
import { useStartMonth } from "./useStartMonth.js";
import { JointPayments, MoneyFlow } from "./WhoPays.jsx";

function MonthNotes({ monthKey: key }) {
  const { db, update } = useData();
  const saved = db.budget_months.find((m) => m.id === key)?.notes || "";
  const [text, setText] = useState(saved);
  const [lastKey, setLastKey] = useState(key);
  if (lastKey !== key) { setLastKey(key); setText(saved); }
  const save = async () => {
    if (text.trim() === saved.trim()) return;
    await update("budget_months", key, { notes: text.trim() });
    toast.success("Notes saved");
  };
  return (
    <Section title="Notes">
      <textarea value={text} onChange={(e) => setText(e.target.value)} onBlur={save} rows={3}
        aria-label={`Notes for ${monthLabel(key)}`} placeholder="Anything worth remembering about this month"
        className="w-full rounded-md border border-border bg-field text-field-foreground px-3 py-2 text-sm placeholder:text-muted focus:outline-2 focus:outline-focus" />
    </Section>
  );
}

export default function Budget() {
  const { db, create, remove, drop, visible, setting, owner, setOwner, people, ownerColor, update } = useData();
  const [params, setParams] = useSearchParams();
  const key = params.get("m") || monthKey();
  // tabs: Plan (the lines), Joint account (who pays, cash flow), Trends (month by month). Kept in the address.
  const view = ["plan", "joint", "trends"].includes(params.get("view")) ? params.get("view") : "plan";
  const go = (n) => setParams({ m: addMonths(key, n), ...(view !== "plan" ? { view } : {}) });
  const setView = (v) => setParams({ ...(params.get("m") ? { m: key } : {}), ...(v !== "plan" ? { view: v } : {}) }, { replace: true });
  const startMonth = useStartMonth();
  const split = setting("split", { needs: 50, wants: 30, savings: 20 });

  const exists = db.budget_months.some((m) => m.id === key);
  const lines = visible(db.budget_lines.filter((l) => l.month === key));
  const by = (g) => lines.filter((l) => l.grp === g);
  // Move a line to a place in a section. Going from Needs to Wants or back changes the split, so that can be undone.
  const place = (id, grp, index) => {
    const line = lines.find((l) => l.id === id), changes = placeLine(lines, id, grp, index);
    if (!changes.length) return;
    const was = changes.map((c) => { const { grp: g, sort } = lines.find((l) => l.id === c.id); return { id: c.id, patch: { grp: g, sort } }; });
    const save = (list) => { lift.remember(); list.forEach((c) => update("budget_lines", c.id, c.patch)); };
    save(changes);
    if (line.grp === grp) return;
    const toastId = toast(`Moved ${line.name || "the line"} to ${GROUPS.find((g) => g.id === grp).label}`, { timeout: 6000,
      actionProps: { children: "Undo", variant: "secondary", onPress: () => { save(was); toast.close(toastId); } } });
  };
  const lift = useLineDrag(place);
  const share = useShare();
  const [billFrom, setBillFrom] = useState(null);
  const [editBill, setEditBill] = useState(null);
  const bills = monthBills(db, visible, key, share);
  const { income, plannedOut, actualOut, actualPlanned } = monthTotals(db, visible, key, share);
  const left = income - plannedOut;
  const earlier = db.budget_months.map((m) => m.id).filter((id) => id < key).sort().at(-1);

  const trend = db.budget_months.map((m) => m.id).sort().slice(-12).map((id) => {
    const t = monthTotals(db, visible, id, share);
    return { label: monthLabel(id, true), planned: t.plannedOut, actual: t.actualOut };
  });

  return (
    <>
      <PageHeader title="Monthly budget"
        description="Plan at the start of the month. Fill in what you spent at the end.">
        <div className="flex items-center justify-center gap-1 w-full sm:w-auto">
          <Button isIconOnly variant="ghost" aria-label="Previous month" onPress={() => go(-1)}><ChevronLeft className="size-4" /></Button>
          <span className="w-36 text-center font-medium leading-tight">{monthLabel(key)}
            {!isCalendarMonths() && <span className="block text-xs text-muted font-normal tabular-nums">{periodLabel(key)}</span>}</span>
          <Button isIconOnly variant="ghost" aria-label="Next month" onPress={() => go(1)}><ChevronRight className="size-4" /></Button>
        </div>
      </PageHeader>

      {!exists ? (
        <Empty title={`No budget for ${monthLabel(key)} yet`}
          action={<Button onPress={() => startMonth(key)}>Start {monthLabel(key)}</Button>}>
          {earlier
            ? `This copies your plan from ${monthLabel(earlier)} so you only need to tweak what's changed.`
            : "We'll start you off with common lines like salary, rent and groceries. Rename or remove any of them. Bills come in automatically from the Bills page."}
        </Empty>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="stat-row grid grid-cols-2 lg:grid-cols-4 gap-6">
            <Stat label={left >= 0 ? "Left to plan" : "Over-planned"} value={money(Math.abs(left))} tone={left < 0 ? "bad" : undefined}
              hint={left < 0 ? "More than comes in" : undefined} />
            <Stat label="Income" value={money(income)} />
            <Stat label="Planned to spend & save" value={money(plannedOut)} />
            <Stat label="Actually spent" value={actualOut != null ? money(actualOut) : "—"}
              hint={actualOut != null ? `Planned ${money(actualPlanned)}` : "Filled in at month end"} />
          </div>

          <Tabs selectedKey={view} onSelectionChange={setView}>
            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
              <Tabs.ListContainer className="w-full sm:w-fit">
                <Tabs.List aria-label="Budget views" className="w-full sm:w-auto">
                  {[["plan", "Plan"], ["joint", "Joint account"], ["trends", "Trends"]].map(([id, label]) => (
                    <Tabs.Tab key={id} id={id} className="flex-1 px-2 sm:px-4 min-h-10 whitespace-nowrap">{label}<Tabs.Indicator /></Tabs.Tab>
                  ))}
                </Tabs.List>
              </Tabs.ListContainer>
              {key === monthKey() && (checkedInThisWeek(setting)
                ? <Link to="/checkin" className="text-sm text-muted hover:text-foreground flex items-center gap-1.5 h-10"><Tick done className="size-4" />Checked in this week</Link>
                : <Link to="/checkin" className="button button--primary w-full sm:w-auto">
                    <CircleCheck className="size-4" />Do your check-in</Link>)}
            </div>
            <Tabs.Panel id="joint" className="flex flex-col gap-6 p-0 pt-6">
              <JointPanel monthKey={key} />
              <JointPayments monthKey={key} />
              <JointCashFlow monthKey={key} />
            </Tabs.Panel>
            <Tabs.Panel id="trends" className="flex flex-col gap-6 p-0 pt-6">
              <MoneyFlow monthKey={key} />
              {trend.length > 1 ? (
                <Section title="Month by month" description="Planned spending and saving vs what actually went out">
                  <TrackBars data={trend} valueKey="actual" trackKey="planned" title={`Spent and saved over ${trend.length} months`}
                    valueLabel="Actual" trackLabel="Planned" />
                </Section>
              ) : <Empty title="Not enough months yet">Once you've budgeted two months, they'll show here side by side.</Empty>}
              <Breakdowns monthKey={key} />
            </Tabs.Panel>
            <Tabs.Panel id="plan" className="flex flex-col gap-6 p-0 pt-6">
          <datalist id="paid-from-places">
            {[...new Set([DEFAULT_PAID_FROM, ...db.budget_lines.map((l) => l.paid_from).filter(Boolean)])].map((p) => <option key={p} value={p} />)}
          </datalist>

          <div ref={lift.box} className="flex flex-col gap-6">
          {GROUPS.map((g) => {
            const rows = by(g.id);
            const groupBills = g.id === "needs" || g.id === "wants"
              ? monthBills(db, (list) => visible(list).filter((b) => billGroup(b) === g.id), key, share) : null;
            const planned = sum(rows.map((r) => r.planned * share(r, key))) + (groupBills?.total ?? 0);
            const pct = income > 0 ? Math.round((planned / income) * 100) : 0;
            const target = split[g.id];
            return (
              <div key={g.id} data-group={g.id} className={`rounded-2xl transition-shadow ${lift.drag?.over === g.id ? "line-target" : ""}`}>
              <Section title={`${g.label} · ${money(planned)}`} description={g.help}
                action={g.id !== "income" && income > 0 && (
                  <span className={`text-xs tabular-nums whitespace-nowrap ${pct > target && g.id !== "savings" ? "text-warning" : "text-muted"}`}>
                    {pct}% of income · aim {target}%
                  </span>
                )}>
                {(rows.length > 0 || g.id === "needs") && (
                  <div className="hidden sm:grid grid-cols-[minmax(0,1fr)_8rem_7.5rem_7.5rem_6rem_auto] gap-2 text-xs text-muted pb-1">
                    <span className="pl-6">Item</span><span>Whose</span><span>Planned</span><span>Actual</span><span className="text-right">Difference</span><span className="text-right">Actions</span>
                  </div>
                )}
                <div className="flex flex-col sm:gap-4">
                {groupBills && (groupBills.items.length > 0 || g.id === "needs") && (
                  <BillsLine bills={groupBills} monthKey={key} title={g.id === "wants" ? "Subscriptions" : "Bills"} onEditBill={setEditBill} />
                )}
                <SortableLines grp={g.id} rows={rows} share={share} lift={lift} place={place} onMakeBill={setBillFrom} />
                </div>
                <Button variant="ghost" size="sm" className="self-start mt-2"
                  onPress={() => create("budget_lines", { month: key, grp: g.id, name: "", owner: "joint", planned: 0,
                    sort: rows.reduce((m, r) => Math.max(m, r.sort + 1), 0) })}>
                  <Plus className="size-4" />Add {g.id === "income" ? "income" : "line"}
                </Button>
              </Section>
              </div>
            );
          })}
          </div>

          <MonthNotes monthKey={key} />
          <Button variant="danger-soft" size="sm" className="self-start" onPress={async () =>
            (await confirmDelete(`Delete ${monthLabel(key)}'s budget?`, "All its lines and weekly check-in spends go too."))
            && remove("budget_months", key, `${monthLabel(key)}'s budget`)}>
            Delete this month's budget
          </Button>
            </Tabs.Panel>
          </Tabs>

          {editBill && <BillForm editing={editBill} onClose={() => setEditBill(null)} />}
          {billFrom && (
            <BillForm title={`Make ${billFrom.name || "this line"} a bill`} onClose={() => setBillFrom(null)}
              editing={{ name: billFrom.name, amount: billFrom.planned, owner: billFrom.owner, grp: billFrom.grp,
                category: billFrom.grp === "wants" ? "subscription" : "bill", frequency: "monthly", start_date: periodRange(key).start }}
              onSaved={async () => { await drop("budget_lines", billFrom.id); toast(`${billFrom.name || "The line"} is now in Bills`); }} />
          )}
        </div>
      )}
    </>
  );
}
