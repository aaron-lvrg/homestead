// Bank-app style activity for Today: a feed of what you've logged
// (check-in spends, bills that came out, money in and out of pots), newest first. The Activity page has it all as a table.
import { useDeferredValue, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Receipt, Wallet } from "@gravity-ui/icons";
import { Button, Card } from "@heroui/react";
import { PALETTE, potColor } from "../../../shared/colors.js";
import { addDays, dateLabel, isoDate, shortDay } from "../../../shared/dates.js";
import { money } from "../../../shared/format.js";
import { amountText, matches } from "../../../shared/search.js";
import { DataTable, sortRows } from "../../components/DataTable.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";
import { OwnerChip } from "../../components/people.jsx";
import { Pickable } from "../../components/PickTotal.jsx";
import { SearchBox } from "../../components/SearchBox.jsx";
import { Amount } from "../../components/Stat.jsx";
import { useData } from "../../data.jsx";
import { useRemembered } from "../../hooks/useRemembered.js";

const shade = (hex) => `color-mix(in oklab, ${hex} 78%, black)`;
const nameColor = (name = "") => PALETTE[[...name].reduce((t, c) => t + c.charCodeAt(0), 0) % PALETTE.length].hex;

// days: how far back to go, or everything if left out
function useActivity(days) {
  const { db, visible } = useData();
  const from = days == null ? "" : addDays(isoDate(), -days);
  const lines = new Map(db.budget_lines.map((l) => [l.id, l]));
  const shownLines = new Set(visible(db.budget_lines).map((l) => l.id));
  const bills = new Map(visible(db.bills).map((b) => [b.id, b]));
  const pots = visible(db.pots).filter((p) => !p.locked);
  const potIndex = new Map(pots.map((p, i) => [p.id, [p, i]]));
  const items = [
    ...db.spends.filter((s) => s.date >= from && shownLines.has(s.line_id)).map((s) => {
      const l = lines.get(s.line_id);
      const name = s.note?.trim() || l.name || "Spending";
      return { id: s.id, date: s.date, at: s.created_at, name, sub: s.note?.trim() ? l.name : l.paid_from?.trim() || "Weekly spending",
        amount: Number(s.amount), owner: l.owner, kind: "spend", color: nameColor(l.name) };
    }),
    ...db.bill_payments.filter((p) => p.status === "paid" && p.due_date >= from && bills.has(p.bill_id)).map((p) => {
      const b = bills.get(p.bill_id);
      return { id: p.id, date: p.due_date, at: p.created_at, name: b.name, sub: "Bill came out", amount: Number(p.amount ?? b.amount), owner: b.owner, kind: "bill", color: nameColor(b.name) };
    }),
    // a bill or a logged spend is already in the list, so not again for coming out of its pot
    ...db.pot_entries.filter((e) => e.date >= from && potIndex.has(e.pot_id) && !e.payment_id && !e.spend_id).map((e) => {
      const [p, i] = potIndex.get(e.pot_id);
      const into = Number(e.amount) >= 0;
      return { id: e.id, date: e.date, at: e.created_at, name: p.name, sub: e.note?.trim() || (into ? "Into pot" : "Out of pot"),
        amount: Math.abs(Number(e.amount)), incoming: !into, owner: p.owner, kind: "pot", color: potColor(p, i) };
    }),
  ];
  return items.sort((a, b) => b.date.localeCompare(a.date) || String(b.at).localeCompare(String(a.at)));
}

function Avatar({ item }) {
  const { ownerColor } = useData();
  const Icon = { bill: Receipt, pot: Wallet }[item.kind];
  return (
    <span className="relative shrink-0" aria-hidden>
      <span className="size-8 swatch grid place-items-center text-white text-[11px] font-medium" style={{ background: shade(item.color) }}>
        {Icon ? <Icon className="size-4" /> : item.name.slice(0, 2).toUpperCase()}
      </span>
      {item.owner !== "joint" && <span className="absolute -right-0.5 -bottom-0.5 size-3 swatch border-2 border-surface" style={{ background: ownerColor(item.owner) }} />}
    </span>
  );
}

const dayLabel = (iso) => { const t = isoDate(); return iso === t ? "Today" : iso === addDays(t, -1) ? "Yesterday" : iso.slice(0, 4) === t.slice(0, 4) ? shortDay(iso) : dateLabel(iso); };
const signed = (i) => `${i.incoming ? "+" : "−"}${money(i.amount)}`;
const Price = ({ item }) => (
  <Pickable id={`activity:${item.id}`} name={item.name} amount={item.incoming ? Number(item.amount) : -item.amount}><Amount row>{signed(item)}</Amount></Pickable>
);
const KIND = { spend: "Spending", bill: "Bill", pot: "Savings pot" };

function Feed({ items }) {
  return (
    <ul className="flex flex-col">
      {items.map((i) => (
        <li key={i.id} className="flex items-center gap-3 py-2.5 border-b border-separator last:border-0 first:pt-0 last:pb-0">
          <Avatar item={i} />
          <span className="flex-1 min-w-0">
            <span className="block text-[15px] truncate">{i.name}</span>
            <span className="block text-xs text-muted truncate">{dayLabel(i.date)} · {i.sub}</span>
          </span>
          <span className={`tabular-nums text-[15px] font-medium ${i.incoming ? "text-success" : ""}`}>
            <Price item={i} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function ActivityTable({ rows, sort, onSort, empty }) {
  return (
    <DataTable label="Activity" rows={rows} sort={sort} onSort={onSort} empty={empty}
      phoneSort={onSort && [["date", "Date", "descending"], ["amount", "Amount"], ["name", "Name"]]}
      columns={[
        { id: "date", label: "Date", hideOnMobile: true },
        { id: "name", label: "Name" },
        { id: "amount", label: "Amount", align: "right" },
        { id: "detail", label: "Details", hideOnMobile: true },
        { id: "kind", label: "Type", hideOnMobile: true },
        { id: "owner", label: "Whose", hideOnMobile: true },
      ].map((c) => ({ ...c, sortable: Boolean(onSort) }))}
      renderCell={(i, col) => ({
        date: <span className="text-sm whitespace-nowrap">{dayLabel(i.date)}</span>,
        name: (
          <span className="flex items-center gap-3 min-w-0">
            <Avatar item={i} />
            <span className="min-w-0">
              <span className="block text-[15px] truncate">{i.name}</span>
              <span className="block sm:hidden text-xs text-muted truncate">{dayLabel(i.date)} · {i.sub}</span>
            </span>
          </span>
        ),
        amount: <span className={`text-[15px] tabular-nums whitespace-nowrap ${i.incoming ? "text-success" : ""}`}><Price item={i} /></span>,
        detail: <span className="text-sm text-muted">{i.sub}</span>,
        kind: <span className="text-sm text-muted whitespace-nowrap">{KIND[i.kind]}</span>,
        owner: <OwnerChip owner={i.owner} />,
      })[col]} />
  );
}

export function ActivityCard() {
  const items = useActivity(31).slice(0, 5);
  return (
    <section className="flex flex-col gap-4" aria-labelledby="today-activity">
      <div className="flex items-baseline justify-between">
        <h2 id="today-activity" className="text-lg font-medium">Activity</h2>
        <Link to="/activity" className="inline-flex items-center gap-0.5 text-sm text-muted hover:text-foreground">See all<ChevronRight className="size-3.5" /></Link>
      </div>
      <Card className={`p-4 sm:p-6 ${items.length ? "lg:hidden" : ""}`}>
        {items.length ? <Feed items={items} />
          : <p className="text-sm text-muted">Spending you log in the check-in, bills that come out and pot top-ups show up here.</p>}
      </Card>
      {items.length > 0 && <div className="hidden lg:block"><ActivityTable rows={items} /></div>}
    </section>
  );
}

const PAGE = 50; // rows drawn at first, and added by Show more

export default function Activity() {
  const { ownerName } = useData();
  const [sort, setSort] = useRemembered("activity", { column: "date", direction: "descending" });
  const [query, setQuery] = useState("");
  const [most, setMost] = useState(PAGE);
  const looking = useDeferredValue(query.trim());
  const all = useActivity(); // already newest first, so equal days keep that order
  const items = !looking ? all : all.filter((i) => matches(looking, [i.name, i.sub, KIND[i.kind], ownerName(i.owner), i.date, dateLabel(i.date), amountText(i.amount)]));
  const rows = sort.column === "date" && sort.direction === "descending" ? items : sortRows(items, sort, {
    date: (i) => i.date, name: (i) => i.name.toLowerCase(), amount: (i) => (i.incoming ? i.amount : -i.amount),
    detail: (i) => i.sub.toLowerCase(), kind: (i) => KIND[i.kind], owner: (i) => i.owner,
  });
  const left = rows.length - most;
  return (
    <>
      <PageHeader title="Activity" description="Everything you've logged: check-in spends, bills that came out and money in and out of pots. Click a column heading to sort" />
      <div className="flex flex-col gap-4">
        {all.length > 0 && <SearchBox label="Search activity" value={query} onChange={(q) => { setQuery(q); setMost(PAGE); }} />}
        {looking && rows.length > 0 && <p className="text-xs text-muted" role="status">{rows.length} found</p>}
        <ActivityTable rows={rows.slice(0, most)} sort={sort} onSort={(s) => { setSort(s); setMost(PAGE); }}
          empty={looking ? `Nothing matches “${looking}”` : "Nothing logged yet"} />
        {left > 0 && (
          <div className="flex flex-col items-center gap-2">
            <Button variant="secondary" onPress={() => setMost(most + PAGE)}>Show {Math.min(left, PAGE)} more</Button>
            <p className="text-xs text-muted tabular-nums">Showing {most} of {rows.length}</p>
          </div>
        )}
      </div>
    </>
  );
}
