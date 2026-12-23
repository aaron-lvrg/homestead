// Made-up sample data so every page has something to show. Used by the welcome screen ("Explore with sample data")
// and by scripts/seed-demo.mjs. Dates are relative to today: five months of history plus the current month.
// api(method, path, body) calls /api/<path> and returns the parsed JSON.
import { addMonths, isoDate } from "../../../shared/dates.js";
import { monthKey } from "../../../shared/paydays.js";

export async function seedDemo(api) {
  const post = (t, row) => api("POST", t, row);
  const today = isoDate();
  const cur = monthKey();
  const M = (n) => addMonths(cur, n);
  const months = [M(-5), M(-4), M(-3), M(-2), M(-1)];
  const Y = Number(cur.slice(0, 4));

  // ---- settings (keeps existing names) ----
  const settings = await api("GET", "settings");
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
  await setSetting(`joint-${M(-1)}`, { a: true, b: true });
  await setSetting(`joint-${cur}`, { a: true });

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
    ["Gym", 35, "monthly", "01-01", "subscription", "b"],
    ["Car insurance", 548, "yearly", "03-02", "insurance", "b"],
    ["Online shopping membership", 95, "yearly", "12-08", "subscription", "a"],
  ].filter(Boolean);
  for (const [name, amount, frequency, md, category, owner] of bills)
    await post("bills", { name, amount, frequency, start_date: `${Y - 1}-${md}`, category, owner });

  // ---- pots with monthly history ----
  const pots = {};
  const holiday = `Holiday ${Y + 1}`;
  for (const [name, target, monthly, color, opening] of [
    ["Emergency fund", 9000, 250, "sage", 3400],
    ["Christmas", 400, 50, "terracotta", 120],
    [holiday, 2400, 200, "teal", 300],
    ["Next car", 4000, 100, "slate", 650],
  ]) {
    const pot = await post("pots", { name, target, monthly, color, owner: "joint" });
    pots[name] = pot;
    await post("pot_entries", { pot_id: pot.id, amount: opening, note: "Starting balance", date: `${M(-5)}-01` });
    for (const m of months) await post("pot_entries", { pot_id: pot.id, amount: monthly, note: "Monthly top-up", date: `${m}-28` });
  }
  await post("pot_entries", { pot_id: pots["Next car"].id, amount: -280, note: "Service and tyres", date: `${months[3]}-14` });
  await post("pot_entries", { pot_id: pots["Emergency fund"].id, amount: 150, note: "Birthday money", date: `${months[2]}-03` });

  // ---- accounts with monthly balances ----
  for (const [name, type, owner, balances] of [
    ["Joint current", "current", "joint", [1240, 1180, 1420, 1310, 1505]],
    [`${people.a} current`, "current", "a", [620, 540, 710, 480, 655]],
    [`${people.b} current`, "current", "b", [410, 520, 380, 600, 545]],
    [uk ? `${people.a} Stocks & Shares ISA` : `${people.a} investments`, uk ? "isa" : "investment", "a", [8200, 8460, 8390, 8810, 9120]],
    [`${people.b} ${lisa}`, uk ? "lisa" : "savings", "b", [5100, 5200, 5300, 5400, 6750]],
    [`${people.a} pension`, "pension", "a", [21400, 21900, 22150, 22800, 23300]],
    [`${people.b} pension`, "pension", "b", [16800, 17150, 17400, 17900, 18350]],
    ["Credit card", "credit", "a", [640, 410, 820, 530, 390]],
    ["Car finance", "debt", "b", [6200, 5980, 5760, 5540, 5320]],
  ]) {
    const acc = await post("accounts", { name, type, owner });
    for (const [i, balance] of balances.entries()) await post("account_balances", { account_id: acc.id, balance, date: `${months[i]}-28` });
  }

  // ---- budgets: the last two months with actuals, this month planned with spends so far ----
  const plan = [
    ["income", "Salary", "a", 2850], ["income", "Salary", "b", 2340],
    ["needs", "Mortgage", "joint", 1150], ["needs", "Groceries", "joint", 460, true], ["needs", "Petrol", "b", 120],
    ["wants", "General spending", "joint", 150, true], ["wants", "Eating out", "joint", 160],
    ["wants", "Hobbies", "a", 60], ["wants", "Hobbies", "b", 60],
    ["savings", "Savings pots", "joint", 600], ["savings", `${people.a} ${isa}`, "a", 300], ["savings", `${people.b} ${lisa}`, "b", 250],
  ];
  const actuals = {
    [M(-2)]: { Mortgage: 1150, Petrol: 134, "Eating out": 188, Hobbies: 55, "Savings pots": 600, [isa]: 300, [lisa]: 250 },
    [M(-1)]: { Mortgage: 1150, Petrol: 109, "Eating out": 142, Hobbies: 72, "Savings pots": 600, [isa]: 300, [lisa]: 250 },
  };
  const weeklySpends = {
    [M(-2)]: { Groceries: [92.4, 118.1, 87.6, 104.3, 71.2], "General spending": [24, 38.5, 41, 29.99] },
    [M(-1)]: { Groceries: [101.2, 96.8, 122.4, 89.9, 64.3], "General spending": [18.5, 52, 33.2, 27.5, 31] },
    [cur]: { Groceries: [98.6, 112.3], "General spending": [21.5, 34.8] },
  };
  const notes = ["Supermarket", "Market", "Corner shop", "Coffee", "Cinema", "Takeaway", "Present for mum", "Pub"];

  const existingMonths = (await api("GET", "budget_months")).map((m) => m.id);
  const lines = await api("GET", "budget_lines");
  for (const m of [M(-2), M(-1), cur]) {
    if (!existingMonths.includes(m)) await post("budget_months", { id: m });
    const mine = lines.filter((l) => l.month === m);
    for (const [grp, name, owner, planned, weekly = false] of plan) {
      const tail = name.split(" ").slice(1).join(" ");
      const act = actuals[m] && !weekly && grp !== "income" ? (actuals[m][name] ?? actuals[m][tail] ?? planned) : null;
      const match = mine.find((l) => !l._used && l.grp === grp && l.owner === owner && l.name === name)
        ?? mine.find((l) => l.grp === grp && l.owner === owner && l.planned === 0 && !l._used);
      const row = { grp, name, owner, planned, weekly, actual: grp === "income" && actuals[m] ? planned : act };
      let line;
      if (match) { match._used = true; line = match; await api("PATCH", `budget_lines/${match.id}`, row); }
      else line = await post("budget_lines", { month: m, ...row });
      for (const [i, amount] of (weeklySpends[m]?.[name] ?? []).entries()) {
        const date = `${m}-${String(Math.min(28, 3 + i * 7)).padStart(2, "0")}`;
        if (date > today) continue;
        await post("spends", { line_id: line.id, amount, note: name === "Groceries" ? notes[i % 3] : notes[3 + (i % 5)], date });
      }
    }
    // zero-amount starter lines left over in an existing month get removed
    for (const l of mine.filter((l) => !l._used && l.planned === 0)) await api("DELETE", `budget_lines/${l.id}`);
  }
  const lastWeek = new Date(); lastWeek.setDate(lastWeek.getDate() - 7);
  await setSetting("checkin-last", isoDate(lastWeek));

  // ---- budget lists and goals ----
  const list = await post("lists", { name: `Christmas ${Y}`, budget: 400, pot_id: pots.Christmas.id });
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
    { name: "Christmas presents", category: "other", target: 400, target_date: `${Y}-12-15`, pot_id: pots.Christmas.id },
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

  // ---- a few days of routine ticks, so Today shows a streak ----
  const daily = (await api("GET", "routine_items")).filter((i) => i.active && i.per === "day");
  const ago = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return isoDate(d); };
  for (const [owner, days] of [["a", 5], ["b", 2]])
    for (let n = 1; n <= days; n++) for (const i of daily) await post("routine_ticks", { item_id: i.id, owner, date: ago(n) });
  if (daily[0]) await post("routine_ticks", { item_id: daily[0].id, owner: "a", date: today });

  await seedMeals(api, setSetting);

  await setSetting("demo", true); // shows the "this is sample data" banner with its clear button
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
async function seedMeals(api, setSetting) {
  if ((await api("GET", "meals")).length) return;
  const ids = {};
  for (const [kind, emoji, name, ingredients, notes] of MEALS) ids[name] = (await api("POST", "meals", { kind, emoji, name, ingredients, notes })).id;
  const staples = await api("POST", "meals", { name: "Every week", always: true, ingredients: "Milk\nEggs\nBread\nButter\n6 apples\nCoffee\nLoo roll" });
  await setSetting("demo-meals", [...Object.values(ids), staples.id]);
  await setSetting("meal-week", {
    ids: ["Spaghetti bolognese", "Roast chicken", "Fajitas", "Salmon and new potatoes", "Homemade pizza", "Tomato soup", "Chicken wraps", "Porridge", "Eggs on toast"].map((n) => ids[n]),
    pinned: [ids["Roast chicken"]], counts: { dinner: 5, lunch: 2, breakfast: 2 },
    got: ["milk", "bread", "potatoes", "carrots", "broccoli", "beef mince"], extras: ["Birthday candles"],
  });
}

// Settings the sample data adds, dropped again when it's cleared.
export const isDemoSetting = (id) => id === "demo" || id === "demo-meals" || id === "checkin-last" || id.startsWith("joint-");
