import { Link, useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "@gravity-ui/icons";
import { Button } from "@heroui/react";
import { spentAndSaved } from "../../../shared/budget.js";
import { addMonths, monthLabel } from "../../../shared/dates.js";
import { monthInsights } from "../../../shared/insights.js";
import { isCalendarMonths, monthKey, periodLabel } from "../../../shared/paydays.js";
import { TrackBars } from "../../components/charts/TrackBars.jsx";
import { FilterTabs } from "../../components/FilterTabs.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";
import { Empty, Section } from "../../components/Section.jsx";
import { useData } from "../../data.jsx";
import { useShare } from "../budget/useShare.js";
import { MoneyFlow } from "../budget/WhoPays.jsx";
import { Breakdowns } from "./Breakdowns.jsx";
import { Year } from "./Year.jsx";

const TONE = { good: "bg-success", check: "bg-warning", plain: "bg-muted" };

function InShort({ monthKey: key }) {
  const { db, visible } = useData();
  const items = monthInsights(db, visible, key, { weight: useShare(), over: key < monthKey() });
  if (!items.length) return null;
  return (
    <Section title="In short" description="Worked out from your own budget and check-ins. This month and later compare plans. Past months use what you spent, where it's filled in">
      <ul className="grid gap-x-6 gap-y-3 lg:grid-cols-2">
        {items.map((i) => (
          <li key={i.text} className="flex items-baseline gap-3 text-[15px]"><span aria-hidden className={`size-2 swatch shrink-0 -translate-y-px ${TONE[i.tone]}`} />{i.text}</li>
        ))}
      </ul>
    </Section>
  );
}

function Month({ tabs }) {
  const { db, visible } = useData();
  const [params, setParams] = useSearchParams();
  const key = params.get("m") || monthKey();
  const go = (n) => setParams({ m: addMonths(key, n) });
  const share = useShare();
  const exists = db.budget_months.some((m) => m.id === key);
  const trend = db.budget_months.map((m) => m.id).sort().slice(-12).map((id) => {
    const { planned, toSave, actual, saved } = spentAndSaved(db, visible, id, share);
    return { label: monthLabel(id, true), plan: planned + toSave, planned, actual, saved: id > monthKey() ? 0 : saved }; // a month that hasn't started hasn't saved anything
  });
  return (
    <>
      <PageHeader title="Insights" description="Where your money goes, a month or a year at a time">
        <div className="flex items-center justify-center gap-1 w-full sm:w-auto">
          <Button isIconOnly variant="ghost" aria-label="Previous month" onPress={() => go(-1)}><ChevronLeft className="size-4" /></Button>
          <span className="w-36 text-center font-medium leading-tight">{monthLabel(key)}
            {!isCalendarMonths() && <span className="block text-xs text-muted font-normal tabular-nums">{periodLabel(key)}</span>}</span>
          <Button isIconOnly variant="ghost" aria-label="Next month" onPress={() => go(1)}><ChevronRight className="size-4" /></Button>
        </div>
      </PageHeader>
      <div className="flex flex-col gap-6">
        {tabs}
        {exists ? <InShort monthKey={key} /> : (
          <Empty title={`No budget for ${monthLabel(key)} yet`} action={<Link to={`/budget?m=${key}`} className="button button--secondary">Go to Monthly budget</Link>}>
            This page fills in from the month's budget.
          </Empty>
        )}
        {exists && <MoneyFlow monthKey={key} />}
        {trend.length > 1 && (
          <Section title="Month by month" description="What you spent against the plan, and what you saved on top. Red is spending over the plan. Savings count as planned until you fill in the actual amount">
            <TrackBars data={trend} valueKey="actual" trackKey="plan" limitKey="planned" savedKey="saved" title={`Spent over ${trend.length} months`}
              valueLabel="Spent" trackLabel="Planned" />
          </Section>
        )}
        {exists && <Breakdowns monthKey={key} />}
      </div>
    </>
  );
}

export default function Insights() {
  const [params, setParams] = useSearchParams();
  const year = params.get("view") === "year";
  const tabs = <FilterTabs label="Look at" value={year ? "year" : "month"} onChange={(v) => setParams(v === "year" ? { view: "year" } : {}, { replace: true })}
    options={[["month", "Month"], ["year", "Year"]]} className="self-start" />;
  return year ? <Year tabs={tabs} /> : <Month tabs={tabs} />;
}
