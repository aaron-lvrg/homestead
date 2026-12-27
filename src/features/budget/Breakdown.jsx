import { money } from "../../../shared/format.js";

// Under what one person moves into the joint account: how it splits up, when some lines are transferred separately
export const Breakdown = ({ g, who }) => <Bullets items={g.parts.filter((p) => p[who] > 0).map((p) => ({ name: p.name, amount: p[who] }))} />;

export function Bullets({ items }) {
  if (!items.length) return null;
  return (
    <ul className="flex flex-col gap-0.5 pl-4 text-sm text-muted" aria-label="Made up of">
      {items.map((p) => (
        <li key={p.name} className="relative pl-3.5 before:absolute before:left-0 before:content-['•']"><span className="tabular-nums text-foreground">{money(p.amount)}</span> for {p.name}</li>
      ))}
    </ul>
  );
}
