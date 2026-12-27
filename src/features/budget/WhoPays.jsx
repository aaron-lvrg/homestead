import { Fragment, useState } from "react";
import { lineSpent, monthBills, potGroup } from "../../../shared/budget.js";
import { money, sum } from "../../../shared/format.js";
import { planPots } from "../../../shared/potplan.js";
import { DEFAULT_PAID_FROM, jointPlan } from "../../../shared/split.js";
import { FunnelChart } from "../../components/charts/FunnelChart.jsx";
import { FilterTabs } from "../../components/FilterTabs.jsx";
import { Dot } from "../../components/Mark.jsx";
import { Pickable } from "../../components/PickTotal.jsx";
import { Section } from "../../components/Section.jsx";
import { useData } from "../../data.jsx";

const into = (l) => l.paid_from?.trim();

// One table answering "how much is how much": each person's income, what they move into each shared
// account or pot, their own spending and saving, and what's left. Columns add down, rows add across,
// and joint bills only appear inside the shared account that pays them, so nothing is counted twice.
function whoPays(db, setting, key) {
  const lines = db.budget_lines.filter((l) => l.month === key);
  const plan = jointPlan(db, setting, key);
  const people = ["a", "b"];
  const by = (p, f) => sum(lines.filter((l) => l.owner === p && f(l)), "planned");
  const personalBills = (p) => monthBills(db, (rows) => rows.filter((b) => b.owner === p), key).total;

  const rows = [];
  const row = (label, values, extra = {}) => {
    const v = Object.fromEntries(people.map((p) => [p, values(p)]));
    rows.push({ label, ...v, together: v.a + v.b + (extra.jointOnly || 0), ...extra });
  };
  row("Income", (p) => by(p, (l) => l.grp === "income"), { jointOnly: by("joint", (l) => l.grp === "income"), kind: "in" });
  const breakdown = (gs) => gs.flatMap((g) => {
    const share = (p) => (g.total > 0 ? g[p] / g.total : 0);
    const items = [...g.items].sort((x, y) => y.amount - x.amount);
    if (g.spare > 0.004) items.push({ name: "Spare", amount: g.spare });
    return items.map((i) => ({ name: i.name, a: i.amount * share("a"), b: i.amount * share("b"), together: i.amount }));
  });
  for (const g of plan.groups.filter((g) => g.funded)) {
    row(`Into ${g.name}`, (p) => g.contrib[p], { kind: "out", place: g.name, breakdown: g.costs > 0 ? breakdown([g]) : [] });
  }
  // shared costs nobody pays into a pot for: split 50/50 or by income
  const unfunded = plan.groups.filter((g) => !g.funded);
  if (unfunded.length) row("Joint account", (p) => sum(unfunded.map((g) => g[p])), { kind: "out", breakdown: breakdown(unfunded) });
  // joint costs that a pot pays for
  for (const p of planPots(db, key).filter((x) => x.spending)) {
    const joint = p.spending.items.filter((i) => i.owner === "joint");
    if (joint.length) row(p.locked ? "Private pot" : p.name, (o) => sum(joint, o), { kind: "out", place: p.locked ? "Private pot" : p.name, breakdown: joint.map((i) => ({ name: i.name, a: i.a, b: i.b, together: i.amount })) });
  }
  row("Own bills & spending", (p) => by(p, (l) => (l.grp === "needs" || l.grp === "wants") && !into(l)) + personalBills(p), { kind: "out" });
  row("Savings", (p) => by(p, (l) => l.grp === "savings" && !into(l)), { kind: "out" });
  const income = rows[0];
  const outs = rows.filter((r) => r.kind === "out");
  const left = Object.fromEntries(["a", "b", "together"].map((c) => [c, income[c] - sum(outs.map((r) => r[c]))]));

  const pots = plan.groups.filter((g) => g.funded).map((g) => {
    const weekly = lines.filter((l) => l.weekly && into(l) === g.name);
    const spent = weekly.length ? sum(potGroup(db, weekly[0]).map((l) => lineSpent(db, l))) : 0;
    return { name: g.name, in: g.total, bills: g.costs, spent, weekly: weekly.length > 0, left: g.total - g.costs - spent };
  });
  // fairness: each person's share of the shared money vs their share of income
  const shared = Object.fromEntries(people.map((p) => [p, sum(plan.groups.filter((g) => g.funded).map((g) => g.contrib[p]))
    + sum(unfunded.map((g) => g[p]))]));
  const sharedTotal = shared.a + shared.b;
  const incomeTotal = income.a + income.b;
  const fair = incomeTotal > 0 && sharedTotal > 0 ? {
    shared, sharedTotal,
    incomeShare: { a: income.a / incomeTotal, b: income.b / incomeTotal },
    paidShare: { a: shared.a / sharedTotal, b: shared.b / sharedTotal },
    byIncome: { a: sharedTotal * income.a / incomeTotal, b: sharedTotal * income.b / incomeTotal },
    ofIncome: { a: income.a ? shared.a / income.a : 0, b: income.b ? shared.b / income.b : 0 },
  } : null;
  return { rows: rows.filter((r) => r.kind === "in" || Math.abs(r.together) > 0.004), left, pots, fair };
}

const isShared = (r) => r.kind === "out" && (r.place || r.label === "Joint account");

// Where each person's pay goes, as a funnel: income, then what's left after the shared accounts,
// after their own bills and spending, and after saving. Switch between the two of you and together.
export function MoneyFlow({ monthKey: key }) {
  const { db, setting, people, ownerColor } = useData();
  const [who, setWho] = useState("a");
  const { rows } = whoPays(db, setting, key);
  if (!rows[0]?.together) return null;
  const val = (pred) => sum(rows.filter(pred).map((r) => r[who] || 0));
  const income = rows[0][who] || 0;
  const shared = val(isShared);
  const own = val((r) => r.label === "Own bills & spending");
  const saved = val((r) => r.label === "Savings");
  const stages = [
    { label: "Income", value: income },
    { label: "After shared costs", value: income - shared, drop: shared, dropLabel: "Into the joint account and pots" },
    { label: "After own spending", value: income - shared - own, drop: own, dropLabel: "Own bills and spending" },
    { label: "Left over", value: income - shared - own - saved, drop: saved, dropLabel: "Saved" },
  ];
  const tabs = [["a", people.a], ["b", people.b], ["together", "Together"]];
  const switcher = (
        <FilterTabs label="Whose money" value={who} onChange={setWho} options={tabs} />
  );
  return (
    <Section title="Where the pay goes" description="Income, then what's left after each step. The pills are what goes out at each one"
      action={<div className="hidden sm:block">{switcher}</div>}>
      <div className="sm:hidden">{switcher}</div>
      <FunnelChart key={who} stages={stages} />
    </Section>
  );
}

// Every shared payment and what each of you puts towards it, grouped by where it's paid from.
// Costs in a shared account are split in the same proportion you each pay in; spare is what's paid in above the costs.
export function JointPayments({ monthKey: key }) {
  const { db, setting, people, ownerColor } = useData();
  const { rows } = whoPays(db, setting, key);
  const shared = rows.filter(isShared);
  if (!shared.length) return null;
  const cols = [["a", people.a, ownerColor("a")], ["b", people.b, ownerColor("b")], ["together", "Together"]];
  const cell = "py-2 px-3 text-right tabular-nums whitespace-nowrap";
  const total = Object.fromEntries(cols.map(([id]) => [id, sum(shared.map((r) => r[id]))]));
  return (
    <Section title="Joint payments" description="Everything that comes out of your shared money, and each of your shares of it">
      <div className="overflow-x-auto -mx-1">
        <table className="w-full min-w-[460px] text-sm">
          <thead>
            <tr className="text-xs text-muted border-b border-separator">
              <th scope="col" className="text-left font-normal py-2 px-1">Payment</th>
              {cols.map(([id, name, color]) => (
                <th key={id} scope="col" className="font-normal py-2 px-3 text-right">
                  <span className="inline-flex items-center gap-1.5">{color && <Dot color={color} />}{name}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shared.map((r) => {
              const place = r.place || DEFAULT_PAID_FROM;
              const items = r.breakdown?.length ? r.breakdown : [{ name: r.label.replace(/^Into /, ""), a: r.a, b: r.b, together: r.together }];
              return (
                <Fragment key={r.label}>
                  {r.breakdown?.length > 0 && (
                    <tr>
                      <th scope="rowgroup" colSpan={4} className="text-left text-xs font-medium text-muted pt-4 pb-1 px-1">{place}</th>
                    </tr>
                  )}
                  {items.map((b, n) => (
                    <tr key={n} className="border-b border-separator">
                      <th scope="row" className={`text-left font-normal py-2 px-1 ${b.name === "Spare" ? "text-muted" : ""}`}>{b.name}</th>
                      {cols.map(([id]) => <td key={id} className={`${cell} ${id === "together" ? "font-medium" : ""} ${b.name === "Spare" ? "text-muted" : ""}`}>
                        <Pickable id={`joint:${key}:${r.label}:${n}:${id}`} name={people[id] ? `${b.name}, ${people[id]}` : b.name} amount={b[id]}>{money(b[id])}</Pickable></td>)}
                    </tr>
                  ))}
                </Fragment>
              );
            })}
            <tr>
              <th scope="row" className="text-left font-medium py-3 px-1">Paid in each month</th>
              {cols.map(([id]) => <td key={id} className={`${cell} py-3 font-medium`}>{money(total[id])}</td>)}
            </tr>
          </tbody>
        </table>
      </div>
    </Section>
  );
}
