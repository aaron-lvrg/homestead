// Homestead's public API: a stable, documented API for scripts, dashboards and AI assistants.
//   /api/v1/...   REST: worked-out figures (summary, months, net-worth, bills/upcoming, pots, food-shop, routine, todos), and every table at /api/v1/tables/{table}
//   /api/mcp      the same figures as MCP tools (Model Context Protocol), for Claude and other AI clients
// Both need an API key (Settings -> API): "Authorization: Bearer lb_..." or "X-API-Key: lb_...".
// Read keys can only read; write keys can also create, change and delete. Private lists and pots stay locked.
// The spec is at /api/v1/openapi.json (no key needed; it holds no data).
import {
  ACCOUNT_TYPES, activeAccounts, inNetWorthView, isDebt, latestBalance, netWorthNow, netWorthParts, netWorthSeries,
} from "../shared/accounts.js";
import { billMonthly, FREQUENCIES, FREQUENCY_HELP, nextDue } from "../shared/bills.js";
import { billGroup, lineActual, monthBills, monthBreakdown, monthTotals, paidAmount, visibleFor, weeklyPots } from "../shared/budget.js";
import { addDays, addMonths, daysBetween, isoDate, monthLabel, setCheckinDay, weekStart } from "../shared/dates.js";
import { accountPaydown, payoff } from "../shared/debts.js";
import { aisleOf, AISLES, readShop, shoppingList, shopSummary } from "../shared/food.js";
import { region, setRegion, sum } from "../shared/format.js";
import { monthKey, periodRange, setPayday } from "../shared/paydays.js";
import { planPots } from "../shared/potplan.js";
import { goalStatus, monthsTo, potBalance, startWait } from "../shared/pots.js";
import { dayScore, streak, tickSet, weekCount } from "../shared/routine.js";
import { shareWeight } from "../shared/split.js";

const r2 = (n) => (n == null ? null : Math.round(Number(n) * 100) / 100);
const DATE_COL = { account_balances: "date", pot_entries: "date", spends: "date", contributions: "date", routine_ticks: "date", bill_payments: "due_date", todos: "due" };
const OWNER_HELP = "Whose money: 'a' or 'b' (one person, plus their share of joint things) or 'joint'. Leave out for everyone";

export function publicApi({ db, COLS, COL_TYPES, send, readJson, redact, privacy, createRow, updateRow, deleteRow }) {
  const TABLES = Object.keys(COLS).sort();
  const NO_UNLOCK = () => privacy({ headers: {} }); // API keys never unlock private lists or pots

  // Every table, as the app sees it, with the app's settings applied (payday, currency, check-in day).
  async function load() {
    const p = await NO_UNLOCK();
    const db_ = {};
    for (const t of TABLES) db_[t] = redact(t, (await db.query(`SELECT * FROM "${t}" ORDER BY created_at, id`)).rows, p)
      .map((r) => (r.created_at instanceof Date ? { ...r, created_at: r.created_at.toISOString() } : r)); // as the app gets it: sorts as text
    const setting = (id, fallback) => db_.settings.find((s) => s.id === id)?.value ?? fallback;
    setPayday(setting("payday", { day: 1 }));
    setRegion(setting("region", null));
    setCheckinDay(setting("reminders", {}).checkinDay);
    db_.pots = planPots(db_, monthKey()); // monthly top-ups from this period's budget, as the app shows them
    return { db: db_, setting, people: setting("people", { a: "Person 1", b: "Person 2" }) };
  }
  const period = (key) => ({ key, label: monthLabel(key), ...periodRange(key) });
  const peopleOut = (people) => ({ a: people.a, b: people.b });

  // ---- figures: the same numbers the app shows ----
  async function summary({ owner } = {}) {
    const { db: d, setting, people } = await load();
    const visible = visibleFor(owner);
    const key = monthKey(), today = isoDate();
    const accounts = activeAccounts(d, visible);
    const pots = visible(d.pots).filter((p) => !p.locked);
    const netWorth = netWorthNow(d, accounts, pots);
    const prev = netWorthSeries(visible(d.accounts), d.account_balances, pots, d.pot_entries).at(-2);
    const weekly = weeklyPots(d, key, visible, people);
    const due = visible(d.bills).filter((b) => b.active).map((b) => ({ name: b.name, amount: r2(b.amount), owner: b.owner, due: nextDue(b, today) }))
      .filter((b) => daysBetween(today, b.due) <= 7).sort((a, b) => a.due.localeCompare(b.due));
    const t = monthTotals(d, visible, key, shareWeight(d, setting, owner));
    return {
      as_of: today, currency: region().currency, owner: owner || "everyone", people: peopleOut(people), period: period(key),
      net_worth: r2(netWorth),
      full_net_worth: r2(netWorthNow(d, accounts, pots, "everything")),
      net_worth_change: prev ? { since: prev.date, amount: r2(netWorth - prev.value) } : null,
      left_to_spend: { total: r2(sum(weekly, "left")), pots: weekly.map((w) => ({ name: w.name, planned: r2(w.planned), spent: r2(w.spent), left: r2(w.left) })) },
      bills_next_7_days: { total: r2(sum(due, "amount")), bills: due },
      this_month: { income: r2(t.income), planned_out: r2(t.plannedOut), actual_out: r2(t.actualOut), unplanned: r2(t.income - t.plannedOut) },
      in_savings_pots: r2(sum(pots.map((p) => potBalance(d.pot_entries, p.id)))),
      debts: r2(sum(accounts.filter((a) => isDebt(a.type)).map((a) => latestBalance(d.account_balances, a.id)?.balance ?? 0))),
    };
  }

  async function months({ owner } = {}) {
    const { db: d, setting } = await load();
    const visible = visibleFor(owner), weight = shareWeight(d, setting, owner);
    const all = d.budget_months.map((m) => m.id).sort().map((key) => {
      const t = monthTotals(d, visible, key, weight);
      return { ...period(key), income: r2(t.income), planned_out: r2(t.plannedOut), actual_out: r2(t.actualOut) };
    });
    return all.map((m, i) => { // said in words, because "is 3,845 more than 3,852?" is just the kind of thing a model gets wrong
      const by = i && r2(m.actual_out - all[i - 1].actual_out);
      return { ...m, finished: m.end < isoDate(), ...(i && { actual_out_vs_previous: by ? `${Math.abs(by)} ${by < 0 ? "less" : "more"} than ${all[i - 1].label}` : `the same as ${all[i - 1].label}` }) };
    });
  }

  async function month({ month: key = monthKey(), owner } = {}) {
    if (!/^\d{4}-\d{2}$/.test(key)) throw Object.assign(new Error("month must look like 2026-12"), { status: 400 });
    const { db: d, setting } = await load();
    const visible = visibleFor(owner), weight = shareWeight(d, setting, owner);
    const t = monthTotals(d, visible, key, weight);
    const bd = monthBreakdown(d, visible, key, weight);
    const potName = (id) => { const p = d.pots.find((x) => x.id === id); return !p ? null : p.locked ? "a private pot" : p.name; };
    return {
      ...period(key), owner: owner || "everyone", planned: d.budget_months.some((m) => m.id === key),
      income: r2(t.income), planned_out: r2(t.plannedOut), actual_out: r2(t.actualOut),
      planned_by_group: Object.fromEntries(Object.entries(bd.groups).map(([g, v]) => [g, r2(v)])),
      // share: how much of a joint row counts for this person (0 when it's paid from a place your own lines already fill)
      lines: visible(d.budget_lines.filter((l) => l.month === key)).sort((a, b) => a.sort - b.sort).map((l) => {
        const actual = lineActual(d, l);
        return { id: l.id, name: l.name, group: l.grp, owner: l.owner, weekly: l.weekly, paid_from: l.paid_from || null, pot: potName(l.pot_id), share: r2(weight(l, key)),
          planned: r2(l.planned), actual: r2(actual), difference: actual == null ? null : r2(l.planned - actual) };
      }),
      bills: monthBills(d, visible, key).items.map((i) => ({ bill_id: i.bill.id, name: i.bill.name, group: billGroup(i.bill), owner: i.bill.owner, date: i.date, pot: potName(i.bill.pot_id),
        ...(i.of && { note: `Put aside this month for ${r2(i.of.amount)} due ${i.due}` }),
        share: r2(weight(i.bill, key)), planned: r2(i.bill.amount), actual: r2(paidAmount(i.bill, i.payment)), status: i.payment?.status ?? "not confirmed" })),
    };
  }

  // From the last figure before 1 January, or the first one since
  const sinceNewYear = (h, accounts, balances) => {
    const start = `${isoDate().slice(0, 4)}-01-01`, from = h.findLast((x) => x.date <= start) ?? h[0], to = h.at(-1);
    if (!from || !to || from === to) return null;
    const added = accounts.filter((a) => { const own = balances.filter((b) => b.account_id === a.id); return own.length && own.every((b) => b.date > from.date); }).map((a) => a.name);
    return { from: from.value, from_date: from.date, to: to.value, to_date: to.date, change: r2(to.value - from.value),
      ...(added.length && { note: `Not all of this is growth: ${added.join(", ")} ${added.length > 1 ? "were" : "was"} only added to Homestead after ${from.date}. Say so` }) };
  };
  async function netWorth({ owner } = {}) {
    const { db: d } = await load();
    const visible = visibleFor(owner);
    const accounts = activeAccounts(d, visible);
    const pots = visible(d.pots).filter((p) => !p.locked);
    const history = (view) => netWorthSeries(visible(d.accounts), d.account_balances, pots, d.pot_entries, view).map((x) => ({ date: x.date, value: r2(x.value) }));
    return {
      now: r2(netWorthNow(d, accounts, pots)), full_net_worth: r2(netWorthNow(d, accounts, pots, "everything")), currency: region().currency,
      full_net_worth_parts: netWorthParts(d, accounts, pots).map((p) => ({ part: p.id, label: p.label, value: r2(p.value) })),
      accounts: accounts.map((a) => { const b = latestBalance(d.account_balances, a.id);
        return { id: a.id, name: a.name, type: a.type, owner: a.owner, debt: isDebt(a.type), in_net_worth: inNetWorthView(a, "savings"), in_full_net_worth: inNetWorthView(a, "everything"), balance: r2(b?.balance), as_of: b?.date ?? null }; }),
      net_worth_change_this_year: sinceNewYear(history("savings"), visible(d.accounts).filter((a) => !a.archived && inNetWorthView(a, "savings")), d.account_balances),
      full_net_worth_change_this_year: sinceNewYear(history("everything"), visible(d.accounts).filter((a) => !a.archived && inNetWorthView(a, "everything")), d.account_balances),
      history: history("savings"), full_history: history("everything"),
    };
  }

  async function upcomingBills({ days = 30, owner } = {}) {
    const { db: d } = await load();
    const today = isoDate(), until = addDays(today, Math.min(366, Math.max(1, Number(days) || 30)));
    const active = visibleFor(owner)(d.bills).filter((b) => b.active);
    const bills = active.map((b) => ({ id: b.id, name: b.name, amount: r2(b.amount), frequency: b.frequency, category: b.category, owner: b.owner, due: nextDue(b, today) }))
      .filter((b) => b.due <= until).sort((a, b) => a.due.localeCompare(b.due));
    return { from: today, to: until, total: r2(sum(bills, "amount")), monthly_cost_of_all_bills: r2(sum(active.map(billMonthly))), bills };
  }

  async function pots({ owner } = {}) {
    const { db: d } = await load();
    return visibleFor(owner)(d.pots).map((p) => {
      if (p.locked) return { id: p.id, owner: p.owner, private: true, locked: true };
      const balance = potBalance(d.pot_entries, p.id), months = p.target > 0 ? monthsTo(balance, p.target, p.monthly, p.rate, startWait(p)) : null;
      return { id: p.id, name: p.name, owner: p.owner, balance: r2(balance), target: r2(p.target),
        ...(p.spending && { needed_this_month_for_bills_and_spending: p.spending.total, pays_for: p.spending.items.map((i) => ({ name: i.name, this_month: i.amount })) }),
        monthly: r2(p.monthly), monthly_from_budget: !!p.monthly_from_budget, start_date: p.start_date ?? null, interest_rate: p.rate ?? null, held_in_account: p.held_in ?? null,
        still_needed: p.target > 0 ? r2(Math.max(0, p.target - balance)) : null, progress: p.target > 0 ? r2(balance / p.target) : null, months_to_target: months === Infinity ? null : months, private: p.private };
    });
  }

  // extra: "what if we paid this much more a month?"
  async function debts({ owner, extra } = {}) {
    const { db: d } = await load();
    const more = Math.max(0, Number(extra) || 0);
    const plan = (p) => (p ? { months: p.months, cleared_in: monthLabel(addMonths(monthKey(), p.months)), interest_to_pay: r2(p.interest) } : null);
    return activeAccounts(d, visibleFor(owner)).filter((a) => isDebt(a.type)).map((a) => {
      const last = latestBalance(d.account_balances, a.id), owed = Number(last?.balance ?? 0);
      const payment = a.payment != null ? Number(a.payment) : accountPaydown(d.account_balances, a.id); // set, or how fast it's been falling
      const now = payoff(owed, payment, a.apr), faster = more ? payoff(owed, (payment || 0) + more, a.apr) : null;
      return { name: a.name, type: a.type, owner: a.owner, owed: r2(owed), as_of: last?.date ?? null, interest_rate: a.apr ?? null, monthly_payment: r2(payment),
        cleared: plan(now), ...(more && { with_extra: { extra_a_month: more, cleared: plan(faster), months_sooner: now && faster ? now.months - faster.months : null,
          interest_saved: now && faster ? r2(now.interest - faster.interest) : null } }) };
    });
  }

  // What a one-off cost would leave, in each of the places it could come from
  async function afford({ amount, owner } = {}) {
    const cost = Number(amount);
    if (!(cost > 0)) throw Object.assign(new Error("amount must be a number above 0"), { status: 400 });
    const s = await summary({ owner }), n = (x) => x.toFixed(2).replace(/\.00$/, "");
    const from = [["this month's spending pots", s.left_to_spend.total], ["income not planned for anything this month", s.this_month.unplanned], ["savings pots", s.in_savings_pots]]
      .map(([place, now]) => ({ place, now, after: r2(now - cost), enough: now >= cost }));
    const yes = from.filter((f) => f.enough), no = from.filter((f) => !f.enough);
    return { cost, from, answer: [yes.length && `Yes, from ${yes.map((f) => `${f.place} (${n(f.after)} left after)`).join(" or ")}.`,
      no.length && `${yes.length ? "Not" : "No, not"} from ${no.map((f) => `${f.place} (${n(-f.after)} short)`).join(" or ")}.`].filter(Boolean).join(" ") };
  }

  // This week's meals and the shopping list, put together as the Food shop page does it
  async function foodWeek() {
    const { db: d, setting } = await load();
    const plan = { ids: [], got: [], extras: [], ...setting("meal-week", {}) };
    const meals = d.meals.filter((m) => !m.always), picked = plan.ids.map((id) => meals.find((m) => m.id === id)).filter(Boolean);
    const got = new Set(plan.got), items = shoppingList([...picked, ...d.meals.filter((m) => m.always), { ingredients: plan.extras.join("\n") }]);
    const shops = d.spends.filter((s) => s.shop).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
    return { picked, got, items, shops };
  }
  async function foodShop({ item } = {}) {
    const { picked, got, items, shops } = await foodWeek();
    const name = (i) => (i.qty === 1 ? i.name : `${r2(i.qty)} ${i.name}`), left = items.filter((i) => !got.has(i.key));
    const word = String(item ?? "").trim().toLowerCase().replace(/s$/, "");
    // "do we need milk?" gets a straight answer. Anything not on the list gets the whole list: models put "food" or "dinner" here too
    const hits = word ? items.filter((i) => i.key.includes(word)) : [];
    if (hits.length) return { answer: hits.map((i) => (got.has(i.key) ? `${name(i)}: already got, no need to buy` : `${name(i)}: still to buy`)).join(". ") };
    return { note: "Meals are picked for the week, not for a set day",
      meals_this_week: Object.fromEntries(["breakfast", "lunch", "dinner"].map((k) => [k, picked.filter((m) => (m.kind || "dinner") === k).map((m) => m.name)])
        .map(([k, xs]) => [`${xs.length} ${k}${xs.length === 1 ? "" : k === "lunch" ? "es" : "s"}`, xs])),
      still_to_buy_count: left.length, still_to_buy: Object.fromEntries(AISLES.map((a) => [a, left.filter((i) => aisleOf(i.name) === a).map(name)]).filter(([, xs]) => xs.length)),
      already_got_no_need_to_buy: items.filter((i) => got.has(i.key)).map(name),
      ...(shops.length && { last_shops: shops.map((s) => ({ date: s.date, where: readShop(s).store || "not noted", cost: Number(s.amount), bought: shopSummary(s) })) }) };
  }
  // The same for scripts: the tool above is worded for a model, so its keys and text change from week to week
  async function foodShopFigures() {
    const { picked, got, items, shops } = await foodWeek();
    return {
      meals: Object.fromEntries(["breakfast", "lunch", "dinner"].map((k) => [k, picked.filter((m) => (m.kind || "dinner") === k).map((m) => m.name)])),
      still_to_buy: items.filter((i) => !got.has(i.key)).length,
      shopping_list: items.map((i) => ({ name: i.name, quantity: r2(i.qty), aisle: aisleOf(i.name), got: got.has(i.key) })),
      last_shops: shops.map((s) => { const { store, topUp } = readShop(s); return { id: s.id, date: s.date, store: store || null, cost: r2(s.amount), top_up: topUp }; }),
    };
  }
  async function savedMeals() {
    const { db: d } = await load();
    return { note: "Every saved meal, NOT what is planned for this week (that is get_food_shop)", saved_meals: d.meals.filter((m) => !m.always).map((m) => ({ name: m.name, for: m.kind || "dinner", ingredients: m.ingredients.split("\n").map((l) => l.trim()).filter(Boolean).join(", "), ...(m.notes && { notes: m.notes }) })) };
  }

  async function routine({ owner } = {}) {
    const { db: d, setting, people } = await load();
    const today = isoDate(), items = d.routine_items.filter((i) => i.active).sort((a, b) => a.sort - b.sort);
    const daily = items.filter((i) => i.per === "day"), weekly = items.filter((i) => i.per === "week"), checkin = setting("checkin-last", "");
    return { today, week_started: weekStart(today), people: (["a", "b"].includes(owner) ? [owner] : ["a", "b"]).map((o) => {
      const set = tickSet(d.routine_ticks, o), done = (i) => set.has(`${i.id}|${today}`), run = streak(daily, set, today);
      return { owner: o, who: people[o], done_today: daily.filter(done).map((i) => i.name), not_done_today: daily.filter((i) => !done(i)).map((i) => i.name),
        streak_days: run.days, streak_includes_today: run.today,
        full_days_in_last_7: Array.from({ length: 7 }, (_, n) => addDays(today, -n)).filter((x) => dayScore(daily, set, x) === 1).length,
        weekly_goals: weekly.map((i) => { const n = weekCount(i, set, today, checkin); return { name: i.name, done_this_week: n, target: i.target, still_to_do: Math.max(0, i.target - n) }; }) };
    }) };
  }

  const GOAL_STATE = { done: "done", ready: "the money is saved", "on-track": "on track", behind: "behind", "no-date": "no date set", "no-target": "no amount set", "no-pot": "no savings pot linked, so nothing is counted as saved" };
  async function goals() {
    const { db: d } = await load();
    return d.goals.map((g) => {
      const pot = d.pots.find((p) => p.id === g.pot_id && !p.locked), saved = pot ? potBalance(d.pot_entries, pot.id) : 0;
      const s = goalStatus(g, saved, pot?.monthly ?? 0, isoDate(), pot?.rate, pot ? startWait(pot) : 0), state = !pot && ["behind", "on-track"].includes(s.state) ? "no-pot" : s.state;
      return { name: g.name, category: g.category, target: r2(g.target), target_date: g.target_date ?? null, status: GOAL_STATE[state], ...(pot && { savings_pot: pot.name, saved: r2(saved), still_needed: r2(Math.max(0, g.target - saved)), saving_a_month: r2(pot.monthly) }),
        ...(s.needMonthly != null && { needed_a_month: r2(s.needMonthly), months_left: s.monthsLeft }), notes: g.notes || null };
    });
  }

  // Gift, holiday and other spending lists. Private ones are left out.
  async function shoppingLists({ owner } = {}) {
    const { db: d } = await load();
    return visibleFor(owner)(d.lists).filter((l) => !l.locked && !l.archived).map((l) => {
      const items = d.list_items.filter((i) => i.list_id === l.id), cost = (i) => Number(i.price) * (i.quantity || 1), total = (xs) => r2(xs.reduce((n, i) => n + cost(i), 0));
      const out = (i) => ({ name: i.quantity > 1 ? `${i.quantity} x ${i.name}` : i.name, [i.quantity > 1 ? "cost_for_all" : "cost"]: r2(cost(i)), ...(i.notes && { notes: i.notes }) });
      const bought = items.filter((i) => i.bought), left = items.filter((i) => !i.bought), budget = Number(l.budget);
      return { name: l.name, budget: budget > 0 ? r2(budget) : null, spent: total(bought), still_to_buy_cost: total(left), total_cost: total(items),
        ...(budget > 0 && { budget_left_after_everything: r2(budget - total(items)) }), still_to_buy: left.map(out), bought: bought.map(out) };
    });
  }

  async function todos({ owner } = {}) {
    const { db: d, people } = await load();
    const today = isoDate();
    const open = visibleFor(owner)(d.todos).filter((t) => t.status !== "done").map((t) => ({ id: t.id, title: t.title, status: t.status, owner: t.owner, who: people[t.owner] ?? "both", due: t.due ?? null, overdue: !!t.due && t.due < today, notes: t.notes || null }));
    return { today, open_count: open.length, open };
  }

  // ---- raw tables ----
  async function list(table, { filters = {}, from, to, limit } = {}) {
    if (!COLS[table]) throw Object.assign(new Error(`Unknown table. Tables: ${TABLES.join(", ")}`), { status: 404 });
    let rows = redact(table, (await db.query(`SELECT * FROM "${table}" ORDER BY created_at, id`)).rows, await NO_UNLOCK());
    for (const [k, v] of Object.entries(filters)) if (COLS[table].has(k)) rows = rows.filter((r) => String(r[k]) === String(v));
    const dc = DATE_COL[table];
    if (dc && from) rows = rows.filter((r) => r[dc] >= from);
    if (dc && to) rows = rows.filter((r) => r[dc] <= to);
    return limit ? rows.slice(-Number(limit)) : rows; // the newest `limit` rows
  }

  const FIGURES = { summary, months, "net-worth": netWorth, "bills/upcoming": upcomingBills, pots, "food-shop": foodShopFigures, routine, todos };

  // ---- REST ----
  async function rest(req, res, url, key) {
    const parts = url.pathname.replace(/^\/api\/v1\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
    const q = Object.fromEntries(url.searchParams);
    const path = parts.join("/");
    if (req.method === "GET" && path === "openapi.json") return send(res, 200, openapi());
    if (!key) return send(res, 401, { error: "Send an API key: Authorization: Bearer lb_... Make one in Settings -> API" });
    if (req.method === "GET" && !path) return send(res, 200, { version: 1, docs: "/api/v1/openapi.json", figures: Object.keys(FIGURES), tables: TABLES.map((t) => `tables/${t}`), key: { name: key.name, scope: key.scope } });
    if (req.method === "GET" && FIGURES[path]) return send(res, 200, await FIGURES[path](q));
    if (req.method === "GET" && parts[0] === "months" && parts.length === 2) return send(res, 200, await month({ ...q, month: parts[1] }));

    const [prefix, table, id] = parts;
    if (prefix !== "tables" || !COLS[table] || parts.length > 3) return send(res, 404, { error: "Not found. See /api/v1/openapi.json" });
    if (req.method === "GET") {
      if (!id) { const { from, to, limit, ...filters } = q; return send(res, 200, await list(table, { filters, from, to, limit })); }
      const row = (await list(table, { filters: { id } }))[0];
      return row ? send(res, 200, row) : send(res, 404, { error: "not found" });
    }
    if (key.scope !== "write") return send(res, 403, { error: "This key is read-only" });
    const p = await NO_UNLOCK();
    const r = req.method === "POST" && !id ? await createRow(table, await readJson(req), p)
      : req.method === "PATCH" && id ? await updateRow(table, id, await readJson(req), p)
        : req.method === "DELETE" && id ? await deleteRow(table, id, p) : { code: 405, body: { error: "method not allowed" } };
    return send(res, r.code, r.body);
  }

  // ---- MCP (Streamable HTTP, JSON responses, no sessions) ----
  const ownerArg = { owner: { type: "string", enum: ["a", "b", "joint"], description: OWNER_HELP } };
  const obj = (properties = {}, required = []) => ({ type: "object", properties, required });
  const READ_TOOLS = [
    { name: "get_summary", run: summary, inputSchema: obj(ownerArg),
      description: "Headline numbers right now: net_worth (savings and investments) and its last change, full_net_worth (that plus pensions, property and vehicles, minus loans and mortgages; can be negative), money left to spend this pay period, bills due in the next 7 days, this month's income vs planned spending, savings pots and debts. Also says who people 'a' and 'b' are. Start here." },
    { name: "list_budget_months", run: months, inputSchema: obj(ownerArg),
      description: "Every month that has a budget, with income, planned spending, actual spending and how that compares with the month before. A month that isn't finished has only part of its spending. Months run payday to payday when a payday is set." },
    { name: "get_month", run: month, inputSchema: obj({ month: { type: "string", description: "YYYY-MM, e.g. 2026-12. Defaults to the current pay period" }, ...ownerArg }),
      description: "One month's budget in detail: every line with planned, actual and the difference (positive = under budget), bills due that month and whether they came out, and totals by group (needs, wants, savings). Line and bill amounts are in full; for one person, totals count each joint row at that row's share (0-1)." },
    { name: "get_net_worth", run: netWorth, inputSchema: obj(ownerArg),
      description: "Net worth now and its history by date, both ways. now/history: savings and investments minus credit cards, leaving out pensions, property, vehicles, loans and mortgages. net_worth_change_this_year and full_net_worth_change_this_year have the change since 1 January, or since the first figure if that's later. full_net_worth/full_history: everything owned minus everything owed (can be negative), with full_net_worth_parts adding up to it. Also every account's latest balance; debts are flagged, and their balance is what's owed as a positive number." },
    { name: "get_upcoming_bills", run: upcomingBills, inputSchema: obj({ days: { type: "number", description: "How far ahead, default 30" }, ...ownerArg }),
      description: "Bills and subscriptions due in the next N days, plus what all active bills cost per month on average." },
    { name: "get_pots", run: pots, inputSchema: obj(ownerArg), description: "Savings pots (holiday, car, emergency fund and so on) with balance, target, still_needed to reach it, monthly top-up (and whether the budget sets it), start_date (no top-ups before it, unless the budget sets one), interest rate (% a year), progress (0-1) and months to reach the target." },
    { name: "get_debts", run: debts, inputSchema: obj({ extra: { type: "number", description: "An extra amount paid each month on top of the usual payment, to see how much sooner each debt clears" }, ...ownerArg }),
      description: "Loans, mortgages and credit cards: what's owed, the monthly payment, when each will be cleared and the interest still to pay. Use extra for \"what if we paid X more a month\": it goes on each debt separately. cleared is null when the payment is missing or doesn't cover the interest." },
    { name: "check_affordable", run: afford, inputSchema: obj({ amount: { type: "number", description: "What it costs" }, ...ownerArg }, ["amount"]),
      description: "Only for buying something when the question gives its price. Says which places have enough for it (this month's spending pots, income not planned for anything, savings pots) and what would be left: answer has the conclusion, so repeat that. Not for savings targets: use get_pots." },
    { name: "get_todos", run: todos, inputSchema: obj(ownerArg), description: "The to-do list: everything not done yet, who it's for, when it's due and whether it's overdue." },
    { name: "get_food_shop", run: foodShop, inputSchema: obj({ item: { type: "string", description: "One ingredient, only when the question names it (milk). Leave out for dinners or the whole list" } }),
      description: "What's for dinner: this week's breakfasts, lunches and dinners, what's still to buy at the supermarket (by aisle) and what's already got. For grocery money, use get_summary." },
    { name: "get_saved_meals", run: savedMeals, inputSchema: obj({}), description: "Every meal the household has saved, with its ingredients and recipe notes. For what goes in a meal, or ideas for what to cook. Not this week's plan: use get_food_shop." },
    { name: "get_routine", run: routine, inputSchema: obj(ownerArg), description: "Habits and routine for each person: what's done and not done today, the streak in days, and weekly goals (like exercise 3 times a week) with how many are left." },
    { name: "get_goals", run: goals, inputSchema: obj({}), description: "Life and money goals: target, date, how much is saved, whether it's on track, and what's needed a month to get there." },
    { name: "get_lists", run: shoppingLists, inputSchema: obj(ownerArg), description: "Shopping lists with a budget, such as Christmas presents or holiday spending: what's bought, what's still to buy, costs and what's left of the budget. Not the food shop: use get_food_shop." },
    { name: "query_table", run: ({ table, filters, from, to, limit }) => list(table, { filters, from, to, limit }),
      inputSchema: obj({ table: { type: "string", enum: TABLES }, filters: { type: "object", description: "Column equals value, e.g. {\"month\":\"2026-12\"}" },
        from: { type: "string", description: "YYYY-MM-DD, for tables with a date" }, to: { type: "string" }, limit: { type: "number", description: "Only the newest N rows" } }, ["table"]),
      description: "Raw rows from any table, for anything the other tools don't cover (e.g. spends, account_balances, bill_payments, goals, list_items, routine_ticks, todos)." },
  ];
  const writeResult = (r) => { if (r.code >= 400) throw new Error(r.body.error); return r.body || { deleted: true }; };
  const POT_HELP = "A bill, or a needs or wants budget line, can be paid from a savings pot: set its pot_id (null = from the account). Ticking the bill, logging a spend or filling in the line's actual then takes the money out of the pot by itself, so never add a pot_entries row for it. "
    + "To fill a pot on payday add pot_entries {pot_id, amount, date, note: 'Monthly top-up', paid_by: a or b}.";
  const BILL_HELP = `A bill repeats from its start_date; its frequency must be one of: ${FREQUENCY_HELP}. `
    + "Its debt_id can be the id of a loan, mortgage or credit card account that the bill pays off (null = none): each paid bill_payment then lowers what's owed, after interest. "
    + "Tick a bill off with a bill_payments row {bill_id, due_date, status: paid or missed, amount}; amount defaults to the bill's.";
  const ACCOUNT_HELP = `An account is {name, type, owner, apr, payment, in_net_worth}: type must be one of ${ACCOUNT_TYPES.map((t) => t.id).join(", ")} (debt = a loan); `
    + "leave in_net_worth out unless asked: pensions, property, vehicles, loans and mortgages then only count in the full net worth (true counts in both figures, false in neither); "
    + "apr is % a year (0 for interest-free) and payment is what's paid off a loan or mortgage each month. Its value is a separate account_balances row; for debts, what's owed as a positive number. A balance added this way is the truth from its date: payments on or before it aren't taken off again.";
  const WRITE_TOOLS = [
    { name: "create_record", run: async ({ table, data }) => writeResult(await createRow(mustTable(table), data ?? {}, await NO_UNLOCK())),
      inputSchema: obj({ table: { type: "string", enum: TABLES }, data: { type: "object" } }, ["table", "data"]),
      description: "Add a row to a table, e.g. a spend {line_id, amount, note, date} or an account balance {account_id, balance, date} or a bill {name, amount, frequency, start_date, owner, category}. " + BILL_HELP + " " + POT_HELP + " " + ACCOUNT_HELP + " Changes real data: confirm with the user first." },
    { name: "update_record", run: async ({ table, id, data }) => writeResult(await updateRow(mustTable(table), id, data ?? {}, await NO_UNLOCK())),
      inputSchema: obj({ table: { type: "string", enum: TABLES }, id: { type: "string" }, data: { type: "object" } }, ["table", "id", "data"]),
      description: "Change some columns of one row. " + BILL_HELP + " " + POT_HELP + " " + ACCOUNT_HELP + " Changes real data: confirm with the user first." },
    { name: "delete_record", run: async ({ table, id }) => writeResult(await deleteRow(mustTable(table), id, await NO_UNLOCK())),
      inputSchema: obj({ table: { type: "string", enum: TABLES }, id: { type: "string" } }, ["table", "id"]),
      description: "Delete one row for good. Deleting a bill_payment unticks it and puts back what it took off a debt or out of a pot. Confirm with the user first." },
  ];
  const mustTable = (t) => { if (!COLS[t]) throw new Error(`Unknown table. Tables: ${TABLES.join(", ")}`); return t; };
  const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

  async function mcp(req, res, key) {
    if (req.method !== "POST") return send(res, 405, { error: "Send MCP JSON-RPC messages with POST" });
    if (!key) return send(res, 401, { error: "Send an API key: Authorization: Bearer lb_... Make one in Settings -> API" });
    const msg = await readJson(req);
    if (msg.id === undefined || msg.id === null) return send(res, 202, ""); // a notification: nothing to answer
    const reply = (result) => send(res, 200, { jsonrpc: "2.0", id: msg.id, result });
    const tools = key.scope === "write" ? [...READ_TOOLS, ...WRITE_TOOLS] : READ_TOOLS;
    if (msg.method === "initialize") return reply({
      protocolVersion: PROTOCOLS.includes(msg.params?.protocolVersion) ? msg.params.protocolVersion : PROTOCOLS[0],
      capabilities: { tools: {} }, serverInfo: { name: "homestead", version: "1.0.0" },
      instructions: "Homestead is a household's budget: monthly budgets (needs, wants, savings), bills, savings pots, accounts and net worth, for two people ('a' and 'b') plus joint money. "
        + "Call get_summary first: it says who a and b are and gives today's numbers. Amounts are in the household's currency (given in get_summary). Months are YYYY-MM and run payday to payday.",
    });
    if (msg.method === "ping") return reply({});
    if (msg.method === "tools/list") return reply({ tools: tools.map(({ run, ...t }) => t) });
    if (msg.method === "tools/call") {
      const tool = tools.find((t) => t.name === msg.params?.name);
      if (!tool) return send(res, 200, { jsonrpc: "2.0", id: msg.id, error: { code: -32602, message: `Unknown tool: ${msg.params?.name}` } });
      try { return reply({ content: [{ type: "text", text: JSON.stringify(await tool.run(msg.params.arguments ?? {})) }] }); }
      catch (e) { return reply({ content: [{ type: "text", text: e.message }], isError: true }); }
    }
    return send(res, 200, { jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: `Method not found: ${msg.method}` } });
  }

  // ---- OpenAPI 3.1, built from the live schema so it never drifts ----
  function openapi() {
    const json = (t) => (/numeric|double|real/.test(t) ? { type: "number" } : /integer|bigint|smallint/.test(t) ? { type: "integer" } : t === "boolean" ? { type: "boolean" }
      : t === "jsonb" ? {} : t === "date" ? { type: "string", format: "date" } : /timestamp/.test(t) ? { type: "string", format: "date-time" } : { type: "string" });
    const schemas = Object.fromEntries(TABLES.map((t) => [t, { type: "object", properties: Object.fromEntries(Object.entries(COL_TYPES[t])
      .filter(([c]) => c !== "secret").map(([c, ty]) => [c, json(ty)])) }]));
    if (schemas.bills) schemas.bills.properties.frequency = { type: "string", enum: FREQUENCIES };
    if (schemas.bills?.properties.debt_id) schemas.bills.properties.debt_id.description = "The loan, mortgage or credit card account this bill pays off. Each paid bill_payment lowers what's owed on it, after interest";
    for (const c of ["paid", "rate", "payment_id"]) if (schemas.account_balances?.properties[c]) Object.assign(schemas.account_balances.properties[c], { readOnly: true, description: "Set by the app when a bill payment lowers this debt" });
    if (schemas.bills?.properties.pot_id) schemas.bills.properties.pot_id.description = "The savings pot this bill is paid from. Each paid bill_payment takes the money out of it";
    if (schemas.budget_lines?.properties.pot_id) schemas.budget_lines.properties.pot_id.description = "On a savings line, the pot it goes into. On a needs or wants line, the pot it's paid from";
    for (const c of ["payment_id", "spend_id", "line_id"]) if (schemas.pot_entries?.properties[c]) Object.assign(schemas.pot_entries.properties[c], { readOnly: true, description: "Set by the app when something paid from the pot takes money out" });
    if (schemas.accounts) schemas.accounts.properties.type = { type: "string", enum: ACCOUNT_TYPES.map((t) => t.id) };
    const ref = (t) => ({ $ref: `#/components/schemas/${t}` });
    const ok = (description, schema = {}) => ({ 200: { description, content: { "application/json": { schema } } } });
    const ownerQ = { name: "owner", in: "query", schema: { type: "string", enum: ["a", "b", "joint"] }, description: OWNER_HELP };
    const paths = {
      "/summary": { get: { summary: "Headline numbers right now", parameters: [ownerQ], responses: ok("Summary") } },
      "/months": { get: { summary: "Every budgeted month with totals", parameters: [ownerQ], responses: ok("Months") } },
      "/months/{month}": { get: { summary: "One month: lines planned vs actual, bills, totals", parameters: [{ name: "month", in: "path", required: true, schema: { type: "string", example: "2026-12" } }, ownerQ], responses: ok("Month") } },
      "/net-worth": { get: { summary: "Net worth now, account balances and history", parameters: [ownerQ], responses: ok("Net worth") } },
      "/bills/upcoming": { get: { summary: "Bills due in the next N days", parameters: [{ name: "days", in: "query", schema: { type: "integer", default: 30 } }, ownerQ], responses: ok("Bills") } },
      "/pots": { get: { summary: "Savings pots with balances and progress", parameters: [ownerQ], responses: ok("Pots") } },
      "/food-shop": { get: { summary: "This week's meals, the shopping list and the last five food shops", responses: ok("Food shop") } },
      "/routine": { get: { summary: "Each person's habits today, streak and weekly goals", parameters: [ownerQ], responses: ok("Routine") } },
      "/todos": { get: { summary: "To-dos that aren't done, and which are overdue", parameters: [ownerQ], responses: ok("To-dos") } },
    };
    for (const t of TABLES) {
      const tag = { tags: ["Tables"] };
      paths[`/tables/${t}`] = {
        get: { ...tag, summary: `List ${t}`, description: "Any column can be a filter (?owner=joint). Tables with a date also take from/to (YYYY-MM-DD). limit returns the newest N.",
          parameters: [{ name: "from", in: "query", schema: { type: "string", format: "date" } }, { name: "to", in: "query", schema: { type: "string", format: "date" } }, { name: "limit", in: "query", schema: { type: "integer" } }],
          responses: ok("Rows", { type: "array", items: ref(t) }) },
        post: { ...tag, summary: `Add to ${t} (write key)`, requestBody: { content: { "application/json": { schema: ref(t) } } }, responses: { 201: { description: "Created", content: { "application/json": { schema: ref(t) } } } } },
      };
      paths[`/tables/${t}/{id}`] = {
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        get: { ...tag, summary: `One row of ${t}`, responses: ok("Row", ref(t)) },
        patch: { ...tag, summary: `Change a row of ${t} (write key)`, requestBody: { content: { "application/json": { schema: ref(t) } } }, responses: ok("Updated", ref(t)) },
        delete: { ...tag, summary: `Delete a row of ${t} (write key)`, responses: { 204: { description: "Deleted" } } },
      };
    }
    return {
      openapi: "3.1.0",
      info: { title: "Homestead API", version: "1", description: "Make a key in Settings -> API. Read keys read; write keys can also change data. Private lists and pots are never unlocked by a key. The same figures are available to AI assistants over MCP at /api/mcp." },
      servers: [{ url: "/api/v1" }],
      security: [{ key: [] }],
      components: { securitySchemes: { key: { type: "http", scheme: "bearer" } }, schemas },
      paths,
    };
  }

  return {
    readTools: READ_TOOLS,
    handle: (req, res, url, key) => (url.pathname === "/api/mcp" ? mcp(req, res, key) : rest(req, res, url, key))
      .catch((e) => { if (e.status) return send(res, e.status, { error: e.message }); throw e; }),
  };
}
