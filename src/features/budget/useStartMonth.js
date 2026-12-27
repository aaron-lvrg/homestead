import { sum } from "../../../shared/format.js";
import { useData } from "../../data.jsx";
import { byOrder } from "../../../shared/order.js";

// Lines for a brand-new month: copy the latest earlier month's plan, or a starter template.
function startMonthLines(db, key) {
  const earlier = db.budget_months.map((m) => m.id).filter((id) => id < key).sort().at(-1);
  if (earlier) {
    return db.budget_lines.filter((l) => l.month === earlier).sort(byOrder)
      .map(({ grp, name, owner, planned, weekly, sort, paid_from, pot_id, separate }) => ({ month: key, grp, name, owner, planned, weekly, sort, paid_from, pot_id, separate }));
  }
  const pots = sum(db.pots, "monthly");
  return [
    { grp: "income", name: "Salary", owner: "a", planned: 0 }, // template order = creation order (sort 0, then created_at)
    { grp: "income", name: "Salary", owner: "b", planned: 0 },
    { grp: "needs", name: "Rent / mortgage", owner: "joint", planned: 0 },
    { grp: "needs", name: "Groceries", owner: "joint", planned: 0 },
    { grp: "wants", name: "General spending", owner: "joint", planned: 0, weekly: true },
    { grp: "wants", name: "Eating out", owner: "joint", planned: 0 },
    { grp: "savings", name: "Savings pots", owner: "joint", planned: Math.round(pots) },
  ].map((l) => ({ ...l, month: key }));
}

export function useStartMonth() {
  const { db, create } = useData();
  return async (key) => {
    const lines = startMonthLines(db, key);
    await create("budget_months", { id: key });
    for (const l of lines) await create("budget_lines", l);
  };
}
