import { monthBills, OUT } from "./budget.js";
import { addDays } from "./dates.js";
import { sum } from "./format.js";
import { billFromPot, lineFromPot } from "./frompot.js";

// Who moves what into the joint account. mode "equal" = 50/50, "income" = in proportion to income.
export function jointSplit(total, incomeA, incomeB, mode = "equal") {
  const share = mode === "income" && incomeA + incomeB > 0 ? incomeA / (incomeA + incomeB) : 0.5;
  const a = Math.round(total * share * 100) / 100;
  return { a, b: Math.round((total - a) * 100) / 100 };
}

// Joint account through a budget month: start from `opening`, money in on each person's payday,
// bills and costs out on their dates (money in lands before money out on the same day).
// Returns end-of-day balances, the lowest point, and the moves in date order.
export function jointCashFlow({ start, end, opening = 0, moves }) {
  const clamp = (d) => (d < start ? start : d > end ? end : d);
  const sorted = moves.map((m) => ({ ...m, date: clamp(m.date) }))
    .sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
  const points = [];
  let bal = opening, i = 0, low = null;
  for (let d = start; d <= end; d = addDays(d, 1)) {
    for (; i < sorted.length && sorted[i].date === d; i++) bal = Math.round((bal + sorted[i].amount) * 100) / 100;
    points.push({ date: d, balance: bal });
    if (!low || bal < low.balance) low = { date: d, balance: bal }; // lowest end-of-day balance
  }
  return { points, low, moves: sorted, closing: bal };
}

export const DEFAULT_PAID_FROM = "Joint account";

// Places you each pay into from your own lines ("Bills -> Joint account", "Food -> Food pot").
const fundedPlaces = (db, key) => new Set(db.budget_lines
  .filter((l) => l.month === key && OUT.includes(l.grp) && l.owner !== "joint" && l.paid_from?.trim())
  .map((l) => l.paid_from.trim()));

// How much of a row counts in the budget totals:
//  - joint costs at a place you pay into (joint bills from the Joint account) count 0, because your
//    contributions into it are already counted, so nothing is counted twice
//  - joint costs paid from a pot count at each person's share of it, which is the same as their share of the joint account
//  - viewing one person, other joint rows count at that person's share; in "Everyone" they count in full
export function shareWeight(db, setting, owner) {
  const plans = {}, funded = {};
  return (row, key) => {
    if (row.owner !== "joint") return 1;
    if ("month" in row ? lineFromPot(db, row) : row.pot_id) {
      if (owner !== "a" && owner !== "b") return 1;
      return (plans[key] ??= jointPlan(db, setting, key)).share[owner];
    }
    const place = row.paid_from?.trim() || DEFAULT_PAID_FROM; // bills have no paid_from: the joint account
    if ((funded[key] ??= fundedPlaces(db, key)).has(place)) return 0;
    if (owner !== "a" && owner !== "b") return 1;
    const plan = (plans[key] ??= jointPlan(db, setting, key));
    const g = plan.groups.find((x) => x.name === place);
    return g && g.costs > 0 ? g[owner] / g.costs : 0.5;
  };
}

// What each person's transfer is made of, when some joint lines are transferred separately: those lines, after everything else.
// Empty when there's nothing to separate. The parts always add up to the transfer.
function transferParts(p, t) {
  const total = t.a + t.b, apart = p.separate.filter((s) => s.amount > 0);
  if (!apart.length || total <= 0) return [];
  const scale = Math.min(1, total / p.costs); // paying in less than it costs: everything goes short alike
  const pence = (n) => Math.round(n * 100) / 100;
  const parts = apart.map((s) => { const all = pence(s.amount * scale), a = pence((all * t.a) / total); return { id: s.id, name: s.name, a, b: pence(all - a) }; });
  const left = (k) => Math.max(0, pence(t[k] - sum(parts, k))), rest = { a: left("a"), b: left("b") };
  if (rest.a + rest.b < 0.05) return parts; // everything is separate
  const name = !p.bills ? "everything else" : p.others ? "bills and everything else" : "bills";
  return [{ id: "rest", name, ...rest }, ...parts];
}

export function jointPlan(db, setting, key) {
  const lines = db.budget_lines.filter((l) => l.month === key);
  const places = {};
  const at = (name) => (places[name] ??= { name, costs: 0, contrib: { a: 0, b: 0 }, items: [], separate: [], bills: false, others: false });
  const cost = (place, name, amount) => {
    const p = at(place);
    p.costs += amount;
    const same = p.items.find((i) => i.name === name);
    if (same) same.amount += amount; else p.items.push({ name, amount });
  };
  for (const l of lines.filter((l) => OUT.includes(l.grp) && !(l.owner === "joint" && lineFromPot(db, l)))) { // paid from a pot: see planPots
    if (l.owner === "joint") {
      const place = l.paid_from?.trim() || DEFAULT_PAID_FROM, name = l.name || "Untitled", amount = Number(l.planned);
      cost(place, name, amount);
      if (l.separate) at(place).separate.push({ id: l.id, name, amount });
      else if (amount > 0) at(place).others = true;
    } else if (l.paid_from?.trim()) at(l.paid_from.trim()).contrib[l.owner] += Number(l.planned);
  }
  for (const { bill, date, of } of monthBills(db, (rows) => rows.filter((b) => b.owner === "joint"), key).items) {
    if (of || billFromPot(db, bill, date)) continue;
    cost(DEFAULT_PAID_FROM, bill.name || "Bill", Number(bill.amount));
    at(DEFAULT_PAID_FROM).bills = true;
  }
  const incomeA = sum(lines.filter((l) => l.grp === "income" && l.owner === "a"), "planned");
  const incomeB = sum(lines.filter((l) => l.grp === "income" && l.owner === "b"), "planned");
  // split is per place: { "Joint account": "income", ... } (older settings: one string for all)
  const splitSetting = setting("joint-split", {});
  const modeFor = (place) => (typeof splitSetting === "string" ? splitSetting : splitSetting[place] || "equal");
  const stored = setting(`joint-${key}`, {});
  const moved = typeof stored.a === "boolean" || typeof stored.b === "boolean" ? { [DEFAULT_PAID_FROM]: stored } : stored;
  const groups = Object.values(places)
    .filter((p) => p.costs > 0 || p.contrib.a + p.contrib.b > 0)
    .sort((x, y) => (x.name === DEFAULT_PAID_FROM ? -1 : y.name === DEFAULT_PAID_FROM ? 1 : x.name.localeCompare(y.name)))
    .map((p) => {
      // If you each say what you put in, those are the transfers. Otherwise split the costs 50/50 or by income.
      const funded = p.contrib.a + p.contrib.b > 0;
      const t = funded ? p.contrib : jointSplit(p.costs, incomeA, incomeB, modeFor(p.name));
      return { ...p, funded, a: t.a, b: t.b, parts: transferParts(p, t), total: t.a + t.b, mode: modeFor(p.name), moved: moved[p.name] || {},
        spare: funded && p.costs > 0 ? t.a + t.b - p.costs : null };
    });
  const main = groups.find((g) => g.name === DEFAULT_PAID_FROM && g.total > 0), half = jointSplit(1000, incomeA, incomeB, modeFor(DEFAULT_PAID_FROM)).a / 1000;
  const a = main ? main.a / main.total : half;
  return {
    share: { a, b: 1 - a }, // of joint costs that aren't in a group, because they're paid from a pot
    costs: sum(groups, "total"), splitSetting, incomeA, incomeB, groups, movedAll: moved,
    allMoved: groups.length > 0 && groups.every((g) => (!g.a || g.moved.a) && (!g.b || g.moved.b)),
  };
}
