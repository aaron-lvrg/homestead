import { monthBreakdown, OUT } from "../../../shared/budget.js";
import { monthLabel } from "../../../shared/dates.js";
import { BarList } from "../../components/charts/BarList.jsx";
import { DonutChart } from "../../components/charts/DonutChart.jsx";
import { TrendChart } from "../../components/charts/TrendChart.jsx";
import { Section } from "../../components/Section.jsx";
import { useData } from "../../data.jsx";
import { GROUP_COLORS, GROUPS } from "../budget/groups.js";
import { useShare } from "../budget/useShare.js";

// The month's plan split into needs, wants, savings and anything unplanned. Also drawn on Today.
export function useMonthDonut(key) {
  const { db, visible, setting } = useData();
  const share = useShare();
  const bd = monthBreakdown(db, visible, key, share);
  const split = setting("split", { needs: 50, wants: 30, savings: 20 });
  const planned = bd.groups.needs + bd.groups.wants + bd.groups.savings;
  const spare = bd.income - planned;
  const data = [
    ...OUT.map((g) => ({ label: GROUPS.find((x) => x.id === g).label, value: bd.groups[g], color: GROUP_COLORS[g],
      note: bd.income > 0 && split[g] != null ? `aim ${split[g]}%` : undefined,
      warn: bd.income > 0 && g !== "savings" && bd.groups[g] / bd.income > (split[g] || 0) / 100 + 0.005 })),
    ...(spare > 0.5 ? [{ label: "Unplanned", value: spare, color: "#8b8698" }] : []),
  ].filter((d) => d.value > 0);
  return { bd, planned, data };
}

export function Breakdowns({ monthKey: key }) {
  const { db, visible } = useData();
  const share = useShare();
  const { bd, planned, data: donut } = useMonthDonut(key);
  if (!planned) return null;
  const rate = db.budget_months.map((m) => m.id).sort().slice(-12).map((id) => {
    const b = monthBreakdown(db, visible, id, share);
    return { date: id, value: b.income > 0 ? (b.groups.savings / b.income) * 100 : null };
  }).filter((r) => r.value != null);
  const label = GROUPS.reduce((m, g) => ({ ...m, [g.id]: g.label }), {});
  return (
    <div className="grid gap-6 lg:grid-cols-2 items-stretch">
      <div className="flex flex-col gap-6 min-w-0 [&>*:last-child]:flex-1">
        <Section title="Where the money goes" meta={`${monthLabel(key)}, as planned`} description="The split of this month's plan. The aims come from your budget split in Settings">
          <DonutChart data={donut} title={bd.income > 0 ? "Income" : "Planned"} />
        </Section>
        {rate.length > 1 && (
          <Section title="Savings rate" description="Share of income going to savings each month">
            <TrendChart data={rate} height={180} headline={`${monthLabel(rate.at(-1).date, true)} savings rate`}
              xFormat={(m) => monthLabel(m, true)} format={(v) => `${Math.round(v)}%`} changeFormat={(v) => `${Math.round(v)} pts`}
              series={[{ key: "value", label: "Saved", color: GROUP_COLORS.savings }]} />
          </Section>
        )}
      </div>
      <Section title="Biggest costs" meta={`${bd.items.length} items`} description="Every line and bill this month, largest first. The bar shows its size next to the biggest" className="min-w-0">
        <BarList paged items={bd.items.map((i) => ({ id: i.id, label: i.name, value: i.amount, color: GROUP_COLORS[i.grp], note: i.bill ? `${label[i.grp]} bill` : label[i.grp] }))} />
      </Section>
    </div>
  );
}
