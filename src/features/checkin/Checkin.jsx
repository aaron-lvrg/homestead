import { Link, useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, CircleCheckFill, Plus } from "@gravity-ui/icons";
import { Button, Input } from "@heroui/react";
import { addMonths, checkinDayName, dateLabel, isoDate, monthLabel } from "../../../shared/dates.js";
import { currencySymbol } from "../../../shared/format.js";
import { isCalendarMonths, monthKey, periodLabel } from "../../../shared/paydays.js";
import { PageHeader } from "../../components/PageHeader.jsx";
import { Empty } from "../../components/Section.jsx";
import { useData } from "../../data.jsx";
import { LeftoverSection } from "../budget/Payday.jsx";
import { useStartMonth } from "../budget/useStartMonth.js";
import { BalanceCheckSection } from "./BalanceCheck.jsx";
import { BillsSection } from "./BillsSection.jsx";
import { ImportCsv } from "./ImportCsv.jsx";
import { PotCard } from "./PotCard.jsx";
import { checkedInThisWeek, CHECKIN_KEY } from "./status.js";

export default function Checkin() {
  const { db, visible, setting, setSetting, create } = useData();
  const [params, setParams] = useSearchParams();
  const key = params.get("m") || monthKey();
  const go = (n) => setParams({ m: addMonths(key, n) });
  const startMonth = useStartMonth();
  const exists = db.budget_months.some((m) => m.id === key);
  // Weekly lines grouped into pots: everything going into the same pot is one card. A pot shows if any of its
  // lines is visible under the sidebar filter, always with both contributions.
  const weekly = db.budget_lines.filter((l) => l.month === key && l.weekly).sort((a, b) => a.sort - b.sort);
  const visibleIds = new Set(visible(weekly).map((l) => l.id));
  const lines = Object.values(weekly.reduce((acc, l) => { (acc[l.paid_from?.trim() || l.id] ??= []).push(l); return acc; }, {}))
    .filter((group) => group.some((l) => visibleIds.has(l.id)));
  const done = checkedInThisWeek(setting);
  const last = setting(CHECKIN_KEY, "");
  // also ticks "Weekly money check-in" on both of your routines, so the month review can count past weeks
  const markDone = async () => {
    const today = isoDate();
    await setSetting(CHECKIN_KEY, today);
    for (const item of db.routine_items.filter((i) => i.auto === "checkin" && i.active)) {
      for (const owner of ["a", "b"]) {
        if (!db.routine_ticks.some((t) => t.item_id === item.id && t.owner === owner && t.date === today)) await create("routine_ticks", { item_id: item.id, owner, date: today });
      }
    }
  };

  const addWeeklyLine = (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    const form = e.currentTarget;
    create("budget_lines", { month: key, grp: "wants", name: f.name, owner: "joint", planned: Number(f.planned) || 0, weekly: true }).then(() => form.reset(), () => {});
  };

  return (
    <>
      <PageHeader title={`${checkinDayName()} check-in`}
        description={`Once a week, go through what you've spent since last ${checkinDayName()} and log it here.`}>
        <div className="flex items-center justify-center gap-1 w-full sm:w-auto">
          <Button isIconOnly variant="ghost" aria-label="Previous month" onPress={() => go(-1)}><ChevronLeft className="size-4" /></Button>
          <span className="w-36 text-center font-medium leading-tight">{monthLabel(key)}
            {!isCalendarMonths() && <span className="block text-xs text-muted font-normal tabular-nums">{periodLabel(key)}</span>}</span>
          <Button isIconOnly variant="ghost" aria-label="Next month" onPress={() => go(1)}><ChevronRight className="size-4" /></Button>
        </div>
      </PageHeader>

      {!exists && key === monthKey() && <div className="mb-6"><BalanceCheckSection /></div>}
      {!exists ? (
        <Empty title={`No budget for ${monthLabel(key)} yet`}
          action={<Button onPress={() => startMonth(key)}>Start {monthLabel(key)}</Button>}>
          The check-in tracks lines from the month's budget, so start the budget first.
        </Empty>
      ) : (
        <div className="flex flex-col gap-6">
          {lines.length > 0 && key === monthKey() && (
            <div className="flex flex-wrap items-center gap-3">
              {done ? (
                <p className="moment-in flex items-center gap-2 text-sm font-medium"><CircleCheckFill className="size-5 text-success" aria-hidden />Checked in this week{last && <span className="text-muted font-normal text-xs">{dateLabel(last)}</span>}</p>
              ) : (
                <>
                  <Button className="w-full sm:w-auto" onPress={markDone}>Done for this week</Button>
                  <span className="text-sm text-muted">{last ? `Last check-in ${dateLabel(last)}` : "Tick this off once you've been through the week"}</span>
                </>
              )}
            </div>
          )}
          {key === monthKey() && <LeftoverSection />}
          {key === monthKey() && <BillsSection />}
          {lines.length === 0 ? (
            <Empty title="Nothing tracked weekly yet">
              Add a line for your flexible spending below, or mark an existing Needs or Wants line with the calendar button on the{" "}
              <Link to={`/budget?m=${key}`} className="underline underline-offset-2">budget page</Link>.
            </Empty>
          ) : (
            <div className="grid gap-6 grid-cols-1 lg:grid-cols-2 [&>*]:min-w-0">
              {lines.map((group) => <PotCard key={group[0].id} lines={group} monthKey={key} />)}
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            {lines.length > 0 && <ImportCsv monthKey={key} groups={lines} />}
            <details className="rounded-3xl bg-default/60 p-4 sm:p-5 text-sm" open={lines.length === 0}>
              <summary className="cursor-pointer font-medium">Track something new each week</summary>
              <form onSubmit={addWeeklyLine} className="flex flex-col sm:flex-row sm:items-end gap-3 mt-4">
                <label className="flex flex-col gap-1 text-sm flex-1 min-w-0">
                  <span className="text-muted">What is it</span>
                  <Input name="name" required placeholder="e.g. General spending" className="w-full" />
                </label>
                <div className="flex items-end gap-2">
                  <label className="flex flex-col gap-1 text-sm flex-1 sm:w-36">
                    <span className="text-muted">Budget for the month</span>
                    <Input name="planned" type="number" step="0.01" min="0" inputMode="decimal" placeholder={currencySymbol()} required className="w-full" />
                  </label>
                  <Button type="submit" variant="secondary"><Plus className="size-4" />Add</Button>
                </div>
              </form>
            </details>
          </div>

          {key === monthKey() && <BalanceCheckSection />}
        </div>
      )}
    </>
  );
}
