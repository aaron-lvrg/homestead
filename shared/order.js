// Lists people arrange by hand: `sort` says where a row goes, and rows nobody has moved keep the order they were added in.
export const byOrder = (a, b) => a.sort - b.sort || a.created_at.localeCompare(b.created_at);

// What to save so that row `id` ends up at `index` of the rows on screen: [{ id, patch }], only for rows that change.
// `all` is every row in its current order. Rows that aren't on screen (closed, or the other person's) stay beside their neighbours.
export function moveRow(all, shown, id, index) {
  const row = all.find((r) => r.id === id);
  if (!row) return [];
  const order = all.filter((r) => r.id !== id), others = shown.filter((r) => r.id !== id);
  const next = others[Math.max(0, index)], last = others.at(-1);
  const at = next ? order.findIndex((r) => r.id === next.id) : last ? order.findIndex((r) => r.id === last.id) + 1 : order.length;
  order.splice(at, 0, row);
  return order.flatMap((r, i) => (r.sort === i ? [] : [{ id: r.id, patch: { sort: i } }]));
}
