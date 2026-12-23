import { sum } from "../../../shared/format.js";

export const itemTotal = (i) => Number(i.price) * (i.quantity || 1);
export function listTotals(db, list) {
  const items = db.list_items.filter((i) => i.list_id === list.id);
  const total = sum(items.map(itemTotal));
  const bought = sum(items.filter((i) => i.bought).map(itemTotal));
  return { items, total, bought, left: list.budget - total };
}
