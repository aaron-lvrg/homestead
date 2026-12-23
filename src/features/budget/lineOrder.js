// Where budget lines go when one is moved. Plain JS, so it can be tested without a browser.
export const byOrder = (a, b) => a.sort - b.sort || a.created_at.localeCompare(b.created_at);

// Needs and Wants can swap lines. Income and Savings keep theirs: a savings line can feed a pot, and income counts the other way.
export const canMoveTo = (grp) => (grp === "needs" || grp === "wants" ? ["needs", "wants"] : [grp]);

// What to save so that line `id` ends up at `index` in `grp`: [{ id, patch }], only for rows that change.
export function placeLine(lines, id, grp, index) {
  const line = lines.find((l) => l.id === id);
  if (!line || !canMoveTo(line.grp).includes(grp)) return [];
  const order = lines.filter((l) => l.grp === grp && l.id !== id).sort(byOrder);
  order.splice(Math.max(0, index), 0, line);
  return order.flatMap((l, i) => {
    const patch = { ...(l.grp !== grp && { grp }), ...(l.sort !== i && { sort: i }) };
    return Object.keys(patch).length ? [{ id: l.id, patch }] : [];
  });
}
