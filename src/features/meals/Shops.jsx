import { Link } from "react-router-dom";
import { addDays, dateLabel, isoDate } from "../../../shared/dates.js";
import { readShop, shopLabel } from "../../../shared/food.js";
import { money, sum } from "../../../shared/format.js";
import { inPeriod, monthKey } from "../../../shared/paydays.js";
import { DataTable, sortRows } from "../../components/DataTable.jsx";
import { useEditor } from "../../components/FormModal.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";
import { Pickable } from "../../components/PickTotal.jsx";
import { Empty } from "../../components/Section.jsx";
import { Amount, Stat } from "../../components/Stat.jsx";
import { useData } from "../../data.jsx";
import { useRemembered } from "../../hooks/useRemembered.js";
import { ShopForm } from "./ShopForm.jsx";

const nameOf = (s) => readShop(s).store || s.note || "Food shop";
export function useShops() {
  const { db, visible } = useData();
  const lines = new Map(visible(db.budget_lines).map((l) => [l.id, l]));
  return db.spends.filter((s) => s.shop && lines.has(s.line_id)).map((s) => ({ ...s, line: lines.get(s.line_id) }))
    .sort((a, b) => (b.date + b.created_at).localeCompare(a.date + a.created_at));
}
const shopsIn = (n) => `${n} shop${n === 1 ? "" : "s"}`;

export function Shops() {
  const ed = useEditor();
  const shops = useShops();
  const [sort, setSort] = useRemembered("shops", { column: "date", direction: "descending" });
  const month = shops.filter((s) => inPeriod(s.date, monthKey()));
  const recent = shops.filter((s) => s.date >= addDays(isoDate(), -91));
  const main = recent.filter((s) => !readShop(s).topUp), topUps = recent.filter((s) => readShop(s).topUp);
  const rows = sort.column === "date" && sort.direction === "descending" ? shops : sortRows(shops, sort, {
    date: (s) => s.date, name: (s) => nameOf(s).toLowerCase(), amount: (s) => Number(s.amount), what: (s) => readShop(s).items.length, line: (s) => s.line.name.toLowerCase(),
  });
  return (
    <>
      <PageHeader title="Past shops" description="Every food shop you've finished, what it cost and what was in it. Tap one to see or change it. The cost is the same one that's in your weekly spending." />
      {!shops.length ? (
        <Empty title="No shops yet" action={<Link to="/meals" className="button button--secondary">Go to Food shop</Link>}>
          When you've paid, press Finish shop on the shopping list and type in the total.
        </Empty>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="stat-row grid grid-cols-2 lg:grid-cols-4 gap-6">
            <Stat label="This month" value={money(sum(month, "amount"))} hint={shopsIn(month.length)} />
            {main.length > 0 && <Stat label="Average weekly shop" value={money(sum(main, "amount") / main.length)} hint={`${shopsIn(main.length)} in the last 3 months`} />}
            {topUps.length > 0 && <Stat label="Top-ups" value={money(sum(topUps, "amount"))} hint={`${topUps.length} in the last 3 months`} />}
            <Stat label="Last shop" value={money(shops[0].amount)} hint={`${nameOf(shops[0])}, ${dateLabel(shops[0].date)}`} />
          </div>
          <DataTable label="Past shops" rows={rows} sort={sort} onSort={setSort} onRowAction={(s) => ed.open(s)}
            phoneSort={[["date", "Date", "descending"], ["amount", "Cost", "descending"], ["name", "Where"]]}
            columns={[
              { id: "date", label: "Date", hideOnMobile: true },
              { id: "name", label: "Where" },
              { id: "what", label: "What", hideOnMobile: true },
              { id: "line", label: "Out of", hideOnMobile: true },
              { id: "amount", label: "Cost", align: "right" },
            ]}
            renderCell={(s, col) => ({
              date: <span className="text-sm whitespace-nowrap">{dateLabel(s.date)}</span>,
              name: (
                <span className="flex flex-col min-w-0">
                  <span className="text-[15px] truncate">{nameOf(s)}</span>
                  <span className="sm:hidden text-xs text-muted line-clamp-2">{[dateLabel(s.date), shopLabel(s)].filter(Boolean).join(" · ")}</span>
                </span>
              ),
              what: <span className="text-sm text-muted">{shopLabel(s) || "Just the total"}</span>,
              line: <span className="text-sm text-muted">{s.line.name || "Weekly spending"}</span>,
              amount: <span className="text-[15px] whitespace-nowrap"><Pickable id={`shop:${s.id}`} name={`${nameOf(s)}, ${dateLabel(s.date)}`} amount={Number(s.amount)}><Amount row>{money(s.amount)}</Amount></Pickable></span>,
            })[col]} />
        </div>
      )}
      {ed.isOpen && <ShopForm key={ed.editing.id} spend={ed.editing} shop={ed.editing.shop} onClose={ed.close} />}
    </>
  );
}
