import { money } from "../../../shared/format.js";
import { jointSplit } from "../../../shared/split.js";
import { useData } from "../../data.jsx";

export const SPLIT_MODES = [["equal", "50/50"], ["income", "By income"]];

// What a split is worked out on: the bills and costs coming out of that account, or what goes in if nothing comes out.
export const splitBase = (g) => (g.costs > 0 ? g.costs : g.total);

// Side-by-side: what you each put in now, and what 50/50 or an income split of the costs would be.
export function SplitPreview({ g, plan }) {
  const { people } = useData();
  const base = splitBase(g);
  const options = [["Now", { a: g.a, b: g.b }], ["50/50", jointSplit(base, plan.incomeA, plan.incomeB, "equal")]];
  if (plan.incomeA + plan.incomeB > 0) options.push(["By income", jointSplit(base, plan.incomeA, plan.incomeB, "income")]);
  return (
    <div className="mt-2 rounded-md bg-default px-3 py-2 text-xs">
      <p className="text-muted mb-1.5">
        Splitting <span className="text-foreground tabular-nums">{money(g.costs > 0 ? g.costs : g.total)}</span>
      </p>
      <table className="w-full tabular-nums">
        <thead>
          <tr className="text-muted"><th className="text-left font-normal" /><th className="text-right font-normal">{people.a}</th><th className="text-right font-normal">{people.b}</th></tr>
        </thead>
        <tbody>
          {options.map(([label, t]) => (
            <tr key={label} className={label === "Now" ? "font-medium" : ""}>
              <th scope="row" className="text-left font-normal text-muted py-0.5">{label}</th>
              <td className="text-right">{money(t.a)}{label !== "Now" && <Delta v={t.a - g.a} />}</td>
              <td className="text-right">{money(t.b)}{label !== "Now" && <Delta v={t.b - g.b} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
const Delta = ({ v }) => (Math.abs(v) < 0.005 ? null
  : <span className={`ml-1.5 ${v > 0 ? "text-warning" : "text-success"}`}>{v > 0 ? "+" : "−"}{money(Math.abs(v))}</span>);

// Which split the current contributions match ("equal", "income", or null for your own split).
export function currentSplit(g, plan) {
  if (!g.funded) return g.mode;
  const near = (t) => Math.abs(g.a - t.a) < 0.01 && Math.abs(g.b - t.b) < 0.01;
  if (near(jointSplit(splitBase(g), plan.incomeA, plan.incomeB, "equal"))) return "equal";
  if (plan.incomeA + plan.incomeB > 0 && near(jointSplit(splitBase(g), plan.incomeA, plan.incomeB, "income"))) return "income";
  return null;
}
