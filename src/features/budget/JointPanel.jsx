import { isoDate } from "../../../shared/dates.js";
import { money } from "../../../shared/format.js";
import { DEFAULT_PAID_FROM, jointPlan } from "../../../shared/split.js";
import { FilterTabs } from "../../components/FilterTabs.jsx";
import { Dot } from "../../components/Mark.jsx";
import { Section } from "../../components/Section.jsx";
import { Amount } from "../../components/Stat.jsx";
import { Tick } from "../../components/Tick.jsx";
import { useData } from "../../data.jsx";
import { Breakdown } from "./Breakdown.jsx";

const SPLIT_MODES = [["equal", "50/50"], ["income", "By income"]];

export function JointPanel({ monthKey: key }) {
  const { db, setting, setSetting, people, ownerColor } = useData();
  const plan = jointPlan(db, setting, key);
  const g = plan.groups.find((x) => x.name === DEFAULT_PAID_FROM) ?? plan.groups[0];
  if (!g) {
    return (
      <Section title="Joint account">
        <p className="text-sm text-muted">Nothing joint yet. Add joint bills on the Bills page, or set a line to Joint.</p>
      </Section>
    );
  }
  const setMode = (mode) => setSetting("joint-split", {
    ...(typeof plan.splitSetting === "string" ? {} : plan.splitSetting), [g.name]: mode,
  });
  const toggle = (k) => setSetting(`joint-${key}`, { ...plan.movedAll, [g.name]: { ...g.moved, [k]: !g.moved[k] && isoDate() } });
  return (
    <Section title="Joint account"
      action={!g.funded && (
        <FilterTabs label="How to split the joint account" value={g.mode} onChange={setMode} options={SPLIT_MODES} />
      )}>
      <p className="figure"><Amount>{money(g.funded ? g.total : g.costs)}</Amount>
        <span className="text-sm text-muted font-normal ml-2">a month</span></p>
      <ul className="flex flex-col">
        {["a", "b"].map((k) => (
          <li key={k} className="flex flex-col gap-1 py-2.5 border-b border-separator last:border-0">
            <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-sm">
              <Dot color={ownerColor(k)} />{people[k]}
              <span className="font-medium tabular-nums">{money(g[k])}</span>
            </span>
            <button role="checkbox" aria-checked={!!g.moved[k]} aria-label={`${people[k]} has paid into the joint account`}
              onClick={() => toggle(k)}
              className="flex items-center gap-2 text-sm text-muted hover:text-foreground rounded-md px-2 py-1 -mr-2 hover:bg-default transition-colors focus-visible:outline-2 focus-visible:outline-focus">
              <Tick done={!!g.moved[k]} />{g.moved[k] ? "Paid in" : "Not yet"}
            </button>
            </div>
            <Breakdown g={g} who={k} />
          </li>
        ))}
      </ul>
      {g.mode === "income" && plan.incomeA + plan.incomeB === 0 && (
        <p className="text-xs text-muted">Add both salaries under Income to split by income.</p>
      )}
    </Section>
  );
}
