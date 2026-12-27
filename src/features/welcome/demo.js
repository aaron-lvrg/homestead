// Made-up sample data so every page has something to show. Used by the welcome screen ("Explore with sample data")
// and by scripts/seed-demo.mjs. Dates are relative to today: eleven months of history plus the current month.
// api(method, path, body) calls /api/<path> and returns the parsed JSON.
import { dueDatesInMonth } from "../../../shared/bills.js";
import { addDays, addMonths, isoDate } from "../../../shared/dates.js";
import { listItem, shoppingList } from "../../../shared/food.js";
import { isCalendarMonths, monthKey, paydayInPeriod, periodRange, setPayday } from "../../../shared/paydays.js";

// Runs a few requests at a time: there are hundreds, and one by one takes too long over the internet.
async function together(jobs, atOnce = 6) {
  const queue = [...jobs];
  await Promise.all(Array.from({ length: atOnce }, async () => { while (queue.length) await queue.shift()(); }));
}
// The same "random" 0 to 1 every time, so the sample data doesn't change between installs.
const wobble = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const pence = (n) => Math.round(n * 100) / 100;

// routineDays: how far back the routine is ticked. Short from the welcome screen, because it's a request per tick.
export async function seedDemo(api, { routineDays = 56 } = {}) {
  const post = (t, row) => api("POST", t, row);
  const settings = await api("GET", "settings");
  setPayday(settings.find((s) => s.id === "payday")?.value ?? { day: 1 });
  const today = isoDate();
  const cur = monthKey();
  const M = (n) => addMonths(cur, n);
  const PAST = 11;
  const months = Array.from({ length: PAST }, (_, i) => M(i - PAST)); // oldest first
  const checkedIn = addDays(today, -7);
  const Y = Number(today.slice(0, 4));
  // The nth day of budget month m, which can start on a payday
  const dayOf = (m, n) => { const { start, end } = periodRange(m), d = addDays(start, n - 1); return d < end ? d : end; };

  // ---- settings (keeps existing names) ----
  const people = settings.find((s) => s.id === "people")?.value ?? { a: "Sam", b: "Alex" };
  // UK-only things (council tax, TV licence, ISAs) only when UK extras are on. No region setting yet = UK, like the app.
  const uk = settings.find((s) => s.id === "region")?.value?.uk ?? true;
  const isa = uk ? "ISA" : "Investments";
  const lisa = uk ? "Lifetime ISA" : "Savings";
  const setSetting = async (id, value) =>
    settings.some((s) => s.id === id)
      ? api("PATCH", `settings/${id}`, { value: JSON.stringify(value) })
      : post("settings", { id, value: JSON.stringify(value) });
  await setSetting("people", { ...people, aColor: people.aColor ?? "slate", bColor: people.bColor ?? "terracotta" });
  for (const m of months) await setSetting(`joint-${m}`, { a: true, b: true });
  await setSetting(`joint-${cur}`, { a: true });

  // ---- pots that Alex pays things from, for the last three months ----
  const since = dayOf(M(-3), 1), insurance = 548;
  // this month's have been moved too, unless payday was in the last few days
  const paid = isCalendarMonths() ? dayOf(cur, 1) : paydayInPeriod(settings.find((s) => s.id === "payday").value, "b", cur);
  const moved = [-3, -2, -1, ...(addDays(paid, 4) <= today ? [0] : [])];
  const due = Array.from({ length: 12 }, (_, i) => i).find((i) => dueDatesInMonth({ start_date: `${Y - 1}-03-02`, frequency: "yearly" }, addMonths(M(-3), i)).length) ?? 11;
  const paidFrom = {};
  for (const [name, color, opening, monthly] of [
    ["Car costs", "brass", pence((insurance * (11 - due)) / 12) + 40, 120 + pence(insurance / 12)], ["Subscriptions", "plum", 0, 45.99], ["Nails", "rose", 0, 35],
  ]) {
    const pot = await post("pots", { name, color, owner: "b" });
    paidFrom[name] = pot.id;
    if (opening) await post("pot_entries", { pot_id: pot.id, amount: opening, note: "Starting balance", date: since });
    for (const n of moved) await post("pot_entries", { pot_id: pot.id, amount: monthly, note: "Monthly top-up", date: dayOf(M(n), 1), paid_by: "b" });
  }

  // ---- bills ----
  const bills = [
    [uk ? "Council tax" : "Property tax", 168, "monthly", "04-01", "bill", "joint"],
    ["Energy", 142, "monthly", "01-12", "bill", "joint"],
    ["Water", 38.5, "monthly", "01-18", "bill", "joint"],
    ["Broadband", 32, "monthly", "01-24", "bill", "joint"],
    ["Home insurance", 27.8, "monthly", "01-03", "insurance", "joint"],
    uk && ["TV licence", 174.5, "yearly", "04-01", "bill", "joint"],
    ["Music streaming", 16.99, "monthly", "01-09", "subscription", "joint"],
    ["Video streaming", 12.99, "monthly", "01-20", "subscription", "a"],
    [`${people.a}'s phone`, 18, "monthly", "01-15", "bill", "a"],
    [`${people.b}'s phone`, 22, "monthly", "01-21", "bill", "b"],
    ["Gym", 35, "monthly", "01-01", "subscription", "b", "Subscriptions"],
    ["Audiobooks", 10.99, "monthly", "01-11", "subscription", "b", "Subscriptions"],
    ["Car insurance", insurance, "yearly", "03-02", "insurance", "b", "Car costs"],
    ["Online shopping membership", 95, "yearly", "12-08", "subscription", "a"],
  ].filter(Boolean);
  const payments = [];
  for (const [name, amount, frequency, md, category, owner, from] of bills) {
    const bill = await post("bills", { name, amount, frequency, start_date: `${Y - 1}-${md}`, category, owner, ...(from && { pot_id: paidFrom[from], pot_since: since }) });
    // everything due before the last check-in is ticked off. Energy costs more over the winter, and one phone bill ran over
    for (const m of [...months, cur]) for (const due_date of dueDatesInMonth(bill, m)) {
      if (due_date >= checkedIn) continue;
      const winter = name === "Energy" && ["01", "02"].includes(m.slice(5)) ? 31.4 : 0;
      const over = name === `${people.b}'s phone` && m === M(-4) ? 9.5 : 0;
      payments.push(() => post("bill_payments", { bill_id: bill.id, due_date, status: "paid", amount: pence(amount + winter + over) }));
    }
  }
  await together(payments);

  // ---- pots with monthly history ----
  const pots = {};
  const holiday = `Holiday ${Y + 1}`;
  for (const [name, target, monthly, color, opening] of [
    ["Emergency fund", 9000, 250, "sage", 1900],
    ["Christmas", 600, 50, "terracotta", 0],
    [holiday, 2400, 200, "teal", 1450],
    ["Next car", 4000, 100, "slate", 300],
  ]) {
    const pot = await post("pots", { name, target, monthly, color, owner: "joint" });
    pots[name] = pot;
    if (opening) await post("pot_entries", { pot_id: pot.id, amount: opening, note: "Starting balance", date: dayOf(months[0], 1) });
    await together(months.map((m) => () => post("pot_entries", { pot_id: pot.id, amount: monthly, note: "Monthly top-up", date: dayOf(m, 28) })));
  }
  await post("pot_entries", { pot_id: pots["Next car"].id, amount: -280, note: "Service and tyres", date: dayOf(M(-2), 14) });
  await post("pot_entries", { pot_id: pots[holiday].id, amount: -2150, note: "This year's holiday", date: dayOf(M(-5), 9) });
  await post("pot_entries", { pot_id: pots["Emergency fund"].id, amount: 150, note: "Birthday money", date: dayOf(M(-3), 3) });

  // ---- accounts with monthly balances ----
  // from the first month to the last, with a wobble either side of a straight line
  const grow = (from, to, wob, n) => months.map((_, i) => Math.round(from + ((to - from) * i) / (PAST - 1) + (i && i < PAST - 1 ? (wobble(n * 40 + i) - 0.5) * wob : 0)));
  for (const [n, [name, type, owner, [from, to, wob], extra]] of [
    ["Joint current", "current", "joint", [1240, 1505, 500]],
    [`${people.a} current`, "current", "a", [620, 655, 300]],
    [`${people.b} current`, "current", "b", [410, 545, 300]],
    [uk ? `${people.a} Stocks & Shares ISA` : `${people.a} investments`, uk ? "isa" : "investment", "a", [5650, 9120, 380]],
    [`${people.b} ${lisa}`, uk ? "lisa" : "savings", "b", [3900, 6750, 60]],
    [`${people.a} pension`, "pension", "a", [18900, 23300, 500]],
    [`${people.b} pension`, "pension", "b", [14600, 18350, 420]],
    ["House", "property", "joint", [279000, 288000, 0]],
    ["Mortgage", "mortgage", "joint", [217400, 213350, 0], { apr: 4.2, payment: 1150 }],
    ["Credit card", "credit", "a", [940, 390, 420]],
    ["Car finance", "debt", "b", [7520, 5320, 0], { apr: 0, payment: 220 }],
  ].entries()) {
    const acc = await post("accounts", { name, type, owner, ...extra });
    await together(grow(from, to, wob, n).map((balance, i) => () => post("account_balances", { account_id: acc.id, balance, date: dayOf(months[i], i ? 28 : 1) }))); // the first on the day the pots start
  }

  // ---- budgets: past months with what was spent, this month planned with spends so far ----
  // `ago` is how many months back: a pay rise and more saving from seven months ago, and groceries creeping up
  const planFor = (ago) => [
    ["income", "Salary", "a", ago > 7 ? 2740 : 2850], ["income", "Salary", "b", 2560],
    ["needs", "Mortgage", "joint", 1150], ["needs", "Groceries", "joint", ago > 7 ? 420 : ago > 2 ? 440 : 460, true, true], ["needs", "Petrol", "b", 120, false, false, "Car costs"], ["needs", "Car finance", "b", 220],
    ["wants", "General spending", "joint", 150, true], ["wants", "Eating out", "joint", 160], ["wants", "Clothes and home", "joint", 140],
    ["wants", "Hobbies", "a", 60], ["wants", "Hobbies", "b", 25], ["wants", "Nails", "b", 35, false, false, "Nails"], ["wants", "Pocket money", "a", 200], ["wants", "Pocket money", "b", 200],
    ["savings", "Savings pots", "joint", 600], ["savings", `${people.a} ${isa}`, "a", ago > 7 ? 150 : 300], ["savings", `${people.b} ${lisa}`, "b", ago > 4 ? 200 : 250],
  ];
  const FIXED = new Set(["Nails", "Mortgage", "Car finance", "Pocket money"]);
  const monthNotes = { 9: "Boiler serviced. Fine for another year", 7: "Pay rise came through, so more goes into savings from here", 5: "Holiday month: ate out more than usual, worth it", 2: "Service and tyres came out of the car pot", 1: "Started on the Christmas presents" };
  const notes = ["Supermarket", "Market", "Farm shop", "Coffee", "Cinema", "Takeaway", "Present for mum", "Pub"];

  const existingMonths = (await api("GET", "budget_months")).map((m) => m.id);
  const lines = await api("GET", "budget_lines");
  await together([...months, cur].map((m, at) => async () => {
    const ago = PAST - at, over = ago > 0;
    if (!existingMonths.includes(m)) await post("budget_months", { id: m, ...(monthNotes[ago] && { notes: monthNotes[ago] }) });
    const mine = lines.filter((l) => l.month === m);
    for (const [n, [grp, name, owner, planned, weekly = false, separate = false, from]] of planFor(ago).entries()) {
      const busy = name === "Eating out" && ago === 5 ? 1.7 : 1; // the holiday
      const spent = grp === "income" || grp === "savings" || FIXED.has(name) ? planned : Math.round(planned * busy * (0.8 + wobble(ago * 20 + n) * 0.38));
      const match = mine.find((l) => !l._used && l.grp === grp && l.owner === owner && l.name === name)
        ?? mine.find((l) => l.grp === grp && l.owner === owner && l.planned === 0 && !l._used);
      const row = { grp, name, owner, planned, weekly, separate, pot_id: from && ago <= 3 ? paidFrom[from] : null, actual: over && !weekly ? spent : null };
      let line;
      if (match) { match._used = true; line = match; await api("PATCH", `budget_lines/${match.id}`, row); }
      else line = await post("budget_lines", { month: m, ...row });
      if (!weekly) continue;
      const shops = name === "Groceries" ? 5 : 4;
      for (let i = 0; i < shops; i++) {
        const date = dayOf(m, Math.min(28, 3 + i * 7));
        if (date > checkedIn) continue;
        const cost = (x) => (planned / shops) * (0.72 + wobble(ago * 60 + n * 9 + x) * 0.5);
        const topUp = name === "Groceries" && i === 4; // a few days after a main shop, so a small one; the two before it cost more
        const amount = pence(topUp ? cost(4) * 0.2 : cost(i) + (name === "Groceries" && i >= 2 ? cost(4) * 0.4 : 0));
        await post("spends", { line_id: line.id, amount, note: topUp ? "Corner shop" : name === "Groceries" ? notes[i % 3] : notes[3 + ((i + ago) % 5)], date,
          ...(name === "Groceries" && { shop: topUp ? { store: "Corner shop", topUp, meals: {}, items: ["Milk", "Bread", "4 bananas"] } : sampleShop(notes[i % 3], ago * 5 + i) }) });
      }
    }
    // zero-amount starter lines left over in an existing month get removed
    for (const l of mine.filter((l) => !l._used && l.planned === 0)) await api("DELETE", `budget_lines/${l.id}`);
  }), 4);
  // what those lines cost came out of their pots in its own month, not today
  const monthOf = new Map((await api("GET", "budget_lines")).map((l) => [l.id, l.month]));
  for (const e of (await api("GET", "pot_entries")).filter((x) => x.line_id)) await api("PATCH", `pot_entries/${e.id}`, { date: dayOf(monthOf.get(e.line_id), 24) });
  await setSetting("checkin-last", checkedIn);

  // ---- budget lists and goals ----
  const list = await post("lists", { name: `Christmas ${Y}`, budget: 600, pot_id: pots.Christmas.id });
  for (const [name, price, bought, quantity = 1, notes = ""] of [["Mum", 60, true, 1, "Candle set from the market"], ["Dad", 45, true],
    [`${people.a}'s brother`, 35, false], ["Nieces", 25, false, 2, "Lego, check ages"],
    ["Secret Santa (work)", 15, true], ["Food shop for the day", 120, false], ["Crackers", 4, false, 6], ["Wrapping paper", 3.5, false, 3]])
    await post("list_items", { list_id: list.id, name, price, bought, quantity, notes });
  const trip = await post("lists", { name: "Holiday spending money", budget: 800, pot_id: pots[holiday].id });
  for (const [name, price] of [["Car hire", 240], ["Day trip", 90], ["Meals out", 350]])
    await post("list_items", { list_id: trip.id, name, price });

  for (const g of [
    { name: "Summer holiday", category: "travel", target: 2400, target_date: `${Y + 1}-06-12`, pot_id: pots[holiday].id, notes: "Two weeks by the sea. Flights booked in January." },
    { name: "Six months of essentials saved", category: "safety", target: 9000, target_date: `${Y + 2}-01-01`, pot_id: pots["Emergency fund"].id },
    { name: "Replace the car", category: "car", target: 4000, target_date: `${Y + 2}-09-01`, pot_id: pots["Next car"].id, notes: "Deposit for something electric once the finance is paid off." },
    { name: "Kitchen refit", category: "home", target: 12000, target_date: `${Y + 3}-04-01`, notes: "Rough quote. Revisit once the car is sorted." },
    { name: "Christmas presents", category: "other", target: 600, target_date: `${Y}-12-15`, pot_id: pots.Christmas.id },
    { name: "Clear the sofa finance", category: "other", target: 900, target_date: `${Y}-06-01`, done: true },
  ]) await post("goals", g);

  // ---- a few to-dos ----
  const inDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return isoDate(d); };
  for (const t of [
    { title: "Book the boiler service", owner: "joint", due: inDays(3) },
    { title: "Renew car insurance", owner: "a", due: inDays(12), notes: "Compare quotes before auto-renew" },
    { title: "Sort the loft", owner: "joint", status: "doing" },
    { title: "Return the work laptop charger", owner: "b", due: inDays(-1) },
    { title: "Hang the bathroom shelf", owner: "a", status: "done", done_at: new Date().toISOString() },
  ]) await post("todos", t);

  // ---- the routine, most days, with a run up to today for Today's streak ----
  const routine = (await api("GET", "routine_items")).filter((i) => i.active && !i.auto);
  const daily = routine.filter((i) => i.per === "day"), weekly = routine.filter((i) => i.per !== "day");
  const ticks = [];
  for (const [o, [owner, often, run]] of [["a", 0.86, 16], ["b", 0.72, 5]].entries())
    for (let n = 1; n <= routineDays; n++) {
      const date = addDays(today, -n);
      const off = n === run + 1 || (n > run && wobble(n * 3 + o * 5000) > 0.95); // a day with nothing ticked ends the streak
      for (const [k, i] of daily.entries()) if (!off && ((n <= run && k === 0) || wobble(n * 7 + k * 900 + o * 5000) < often)) ticks.push({ item_id: i.id, owner, date });
      for (const [k, i] of weekly.entries()) if (wobble(n * 11 + k * 700 + o * 5000) < often / 2) ticks.push({ item_id: i.id, owner, date });
    }
  if (daily[0]) ticks.push({ item_id: daily[0].id, owner: "a", date: today });
  await together(ticks.map((t) => () => post("routine_ticks", t)));

  await seedMeals(api, setSetting);

  await setSetting("demo", { tickedTo: checkedIn }); // shows the "this is sample data" banner with its clear button
  await setSetting("onboarded", true);
}

// Sample meals, this week's plan and a half-done shopping list. Skipped if there are meals already.
// Clearing the sample data keeps meals, so the ids of these are noted in "demo-meals" to tell them from your own.
const MEALS = [
  ["dinner", "🍝", "Spaghetti bolognese", "500g beef mince\n2 onions\n2 garlic cloves\n2 tins chopped tomatoes\nSpaghetti\nParmesan", "Double it and freeze half"],
  ["dinner", "🍗", "Roast chicken", "Whole chicken\nPotatoes\n4 carrots\nBroccoli\nGravy granules", "Save the leftovers for the pie"],
  ["dinner", "🍛", "Chicken curry", "Chicken thighs\n2 onions\nCurry paste\nCoconut milk\nRice\nNaan breads", ""],
  ["dinner", "🌮", "Fajitas", "Chicken breasts\n3 peppers\n2 onions\nFajita seasoning\nTortilla wraps\nCheddar\nSalsa", ""],
  ["dinner", "🐟", "Salmon and new potatoes", "2 salmon fillets\nNew potatoes\nGreen veg\nLemon", "20 minutes, good for a busy night"],
  ["dinner", "🍕", "Homemade pizza", "2 pizza bases\nPassata\nMozzarella\nPepperoni\nBasil", ""],
  ["dinner", "🥘", "Veggie chilli", "2 tins kidney beans\n2 tins chopped tomatoes\n2 peppers\n2 onions\nRice\nSour cream", ""],
  ["dinner", "🥧", "Chicken and leek pie", "Puff pastry\n2 leeks\nDouble cream\nChicken stock", "Uses up the roast"],
  ["lunch", "🍅", "Tomato soup", "2 tins tomato soup\nCrusty rolls", ""],
  ["lunch", "🥪", "Ham and cheese sandwiches", "Ham\nCheddar\nTomatoes", ""],
  ["lunch", "🥗", "Chicken wraps", "Tortilla wraps\nLettuce\nMayo", ""],
  ["breakfast", "🥣", "Porridge", "Oats\nHoney\n4 bananas", ""],
  ["breakfast", "🍳", "Eggs on toast", "Eggs\nBread", ""],
  ["breakfast", "🫐", "Yoghurt and berries", "Greek yoghurt\nBlueberries", ""],
];
const STAPLES = "Milk\nEggs\nBread\nButter\n6 apples\nCoffee\nLoo roll";
// A past food shop: that week's meals, moving along the list each time, and everything they needed.
function sampleShop(store, week) {
  const pick = (kind, n) => { const all = MEALS.filter((m) => m[0] === kind); return Array.from({ length: n }, (_, i) => all[(week * n + i) % all.length]); };
  const meals = { dinner: pick("dinner", 5), lunch: pick("lunch", 2), breakfast: pick("breakfast", 2) };
  return { store, meals: Object.fromEntries(Object.entries(meals).map(([kind, xs]) => [kind, xs.map(([, emoji, name]) => `${emoji} ${name}`)])),
    items: shoppingList([...Object.values(meals).flat().map((m) => ({ ingredients: m[3] })), { ingredients: STAPLES }]).map(listItem) };
}
async function seedMeals(api, setSetting) {
  if ((await api("GET", "meals")).length) return;
  const ids = {};
  for (const [kind, emoji, name, ingredients, notes] of MEALS) ids[name] = (await api("POST", "meals", { kind, emoji, name, ingredients, notes })).id;
  const staples = await api("POST", "meals", { name: "Every week", always: true, ingredients: STAPLES });
  await setSetting("demo-meals", [...Object.values(ids), staples.id]);
  await setSetting("meal-week", {
    ids: ["Spaghetti bolognese", "Roast chicken", "Fajitas", "Salmon and new potatoes", "Homemade pizza", "Tomato soup", "Chicken wraps", "Porridge", "Eggs on toast"].map((n) => ids[n]),
    pinned: [ids["Roast chicken"]], counts: { dinner: 5, lunch: 2, breakfast: 2 },
    got: ["milk", "bread", "potatoes", "carrots", "broccoli", "beef mince"], extras: ["Birthday candles"],
  });
}

// Settings the sample data adds, dropped again when it's cleared.
export const isDemoSetting = (id) => id === "demo" || id === "demo-meals" || id === "checkin-last" || id.startsWith("joint-");
