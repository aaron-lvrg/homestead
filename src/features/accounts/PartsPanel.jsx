import { money } from "../../../shared/format.js";
import { OwnerChip } from "../../components/people.jsx";
import { Section } from "../../components/Section.jsx";

export function PartsPanel({ parts, total }) {
  const amount = (v) => <span className={`tabular-nums whitespace-nowrap ${v < 0 ? "text-danger" : ""}`}>{money(v)}</span>;
  return (
    <Section title="What makes it up" description="Savings is the same figure as the Savings view. A car or house isn't linked to the loan that paid for it: each counts on its own">
      <ul className="flex flex-col">
        {parts.map((p) => (
          <li key={p.id} className="flex flex-col gap-1 py-2 border-b border-separator text-sm">
            <span className="flex items-center justify-between gap-3"><span>{p.label}</span>{amount(p.value)}</span>
            {p.accounts.map((a) => (
              <span key={a.id} className="flex items-center justify-between gap-3 pl-4 text-xs text-muted">
                <span className="flex items-center gap-2 min-w-0"><span className="truncate">{a.name || "Untitled"}</span><OwnerChip owner={a.owner} /></span>
                <span className="tabular-nums whitespace-nowrap">{money(a.value)}</span>
              </span>
            ))}
          </li>
        ))}
        <li className="flex items-center justify-between gap-3 pt-3 text-sm font-medium"><span>Net worth</span>{amount(total)}</li>
      </ul>
      {parts.length === 1 && <p className="text-sm text-muted">Add a pension, property, vehicle, mortgage or loan with <span className="text-foreground">Add account</span> and it shows up here.</p>}
    </Section>
  );
}
