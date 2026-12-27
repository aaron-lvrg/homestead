import { OUT } from "../../../shared/budget.js";
import { money, sum } from "../../../shared/format.js";
import { jointSplit } from "../../../shared/split.js";
import { FilterTabs } from "../../components/FilterTabs.jsx";
import { Dot } from "../../components/Mark.jsx";
import { MovedButton } from "../../components/MovedButton.jsx";
import { Tick } from "../../components/Tick.jsx";
import { useData } from "../../data.jsx";
import { Breakdown } from "./Breakdown.jsx";
import { currentSplit, SPLIT_MODES, splitBase, SplitPreview } from "./SplitPreview.jsx";

// Uses everyone's rows, whoever is picked in "Showing": the split is about both of you.
export function JointTransfers({ monthKey: key, plan, editable = false, who }) {
  const { db, people, ownerColor, setSetting, update, create } = useData();
  // For a pot you each pay into, picking a split rewrites your two contribution lines to it, same total.
  const applySplit = async (g, mode) => {
    const target = jointSplit(splitBase(g), plan.incomeA, plan.incomeB, mode);
    for (const k of ["a", "b"]) {
      const mine = db.budget_lines.filter((l) => l.month === key && l.owner === k && OUT.includes(l.grp) && l.paid_from?.trim() === g.name);
      const have = sum(mine, "planned");
      if (!mine.length) {
        if (target[k] > 0) await create("budget_lines", { month: key, grp: "needs", owner: k, name: g.name, planned: target[k], paid_from: g.name });
        continue;
      }
      // spread over that person's lines in proportion (usually just one); the last line takes the rounding
      let left = target[k];
      for (const [i, l] of mine.entries()) {
        const amount = i === mine.length - 1 ? left
          : Math.round((have > 0 ? (l.planned / have) * target[k] : target[k] / mine.length) * 100) / 100;
        left = Math.round((left - amount) * 100) / 100;
        if (Math.abs(amount - l.planned) > 0.004) await update("budget_lines", l.id, { planned: amount });
      }
    }
  };
  const setMode = (g, mode) => setSetting("joint-split", {
    ...(typeof plan.splitSetting === "string" ? Object.fromEntries(plan.groups.map((x) => [x.name, plan.splitSetting])) : plan.splitSetting),
    [g.name]: mode,
  });
  const toggle = (g, k) => setSetting(`joint-${key}`, { ...plan.movedAll, [g.name]: { ...g.moved, [k]: !g.moved[k] } });
  const moved = (g, k) => (
    <button role="checkbox" aria-checked aria-label={`${people[k]} has moved the money into ${g.name}`} title="Press to undo"
      onClick={() => toggle(g, k)}
      className="flex items-center gap-2 min-h-8 text-sm text-muted hover:text-foreground rounded-md px-2 -mr-2 hover:bg-default transition-colors focus-visible:outline-2 focus-visible:outline-focus">
      <Tick done />Moved
    </button>
  );
  const mine = who ? plan.groups.filter((g) => g[who] > 0) : [];
  if (mine.length === 1) { // the to-do's title already says how much and where
    const [g] = mine;
    return <div className="flex">{g.moved[who] ? moved(g, who) : <MovedButton what={`${people[who]} into ${g.name}`} onPress={() => toggle(g, who)} />}</div>;
  }
  if (who) return (
    <ul className="flex flex-col gap-2">
      {mine.map((g) => (
        <li key={g.name} className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm flex items-center gap-2 min-w-0"><Dot color={ownerColor(who)} />
              <span className="min-w-0"><span className="font-medium tabular-nums">{money(g[who])}</span> into {g.name}</span></span>
            {g.moved[who] ? moved(g, who) : <MovedButton what={`${people[who]} into ${g.name}`} onPress={() => toggle(g, who)} />}
          </div>
          <Breakdown g={g} who={who} />
        </li>
      ))}
    </ul>
  );
  return (
    <div className="flex flex-col gap-6">
      {plan.groups.map((g) => (
        <div key={g.name}>
          {(plan.groups.length > 1 || editable) && (
            <div className="text-xs text-muted flex flex-wrap items-center justify-between gap-2 pb-1">
              <span className="text-sm text-foreground font-medium">{g.name} <span className="tabular-nums text-muted font-normal">{money(g.total)}</span></span>
              {editable && (
                <span className="flex flex-wrap items-center gap-2">
                  {g.funded && !currentSplit(g, plan) && <span>Your own split</span>}
                  <FilterTabs label={`How to split ${g.name}`} value={currentSplit(g, plan)} onChange={(id) => (g.funded ? applySplit(g, id) : setMode(g, id))}
                    options={SPLIT_MODES.map(([id, label]) => [id, label, null, undefined,
                      g.funded ? `Set your contributions to ${id === "equal" ? "half each" : "match your incomes"} of what comes out` : undefined])} />
                </span>
              )}
            </div>
          )}
          <ul className="flex flex-col">
            {["a", "b"].filter((k) => g[k] > 0).map((k) => (
              <li key={k} className="flex flex-col gap-1 py-2 border-b border-separator last:border-0">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 text-sm min-w-0">
                    <Dot color={ownerColor(k)} />
                    <span className="truncate">{people[k]} <span className="font-medium tabular-nums">{money(g[k])}</span></span>
                  </span>
                  {g.moved[k] ? moved(g, k) : <MovedButton what={`${people[k]} into ${g.name}`} onPress={() => toggle(g, k)} />}
                </div>
                <Breakdown g={g} who={k} />
              </li>
            ))}
          </ul>
          {editable && g.funded && (
            <details className="mt-1 text-xs">
              <summary className="text-muted cursor-pointer hover:text-foreground w-fit">Compare 50/50 and by income</summary>
              <SplitPreview g={g} plan={plan} />
            </details>
          )}
          {g.spare != null && (
            <p className="text-xs text-muted pt-2 flex flex-wrap justify-between gap-2">
              <span>Bills <span className="tabular-nums text-foreground">{money(g.costs)}</span></span>
              <span className={`tabular-nums font-medium ${g.spare < 0 ? "text-danger" : "text-success"}`}>
                {g.spare < 0 ? `${money(-g.spare)} short` : `${money(g.spare)} spare`}
              </span>
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
