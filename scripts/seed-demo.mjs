// Fills a TEST install with a year of made-up demo data so every page has something to show (same data as the welcome
// screen's "Explore with sample data"; see src/features/welcome/demo.js).
//   node scripts/seed-demo.mjs http://localhost:3000
// Clear it afterwards from the banner at the top of the app.
import { seedDemo } from "../src/features/welcome/demo.js";

const BASE = process.argv[2];
if (!BASE) { console.error("Usage: node scripts/seed-demo.mjs http://localhost:3000  (a test install, never your real one)"); process.exit(1); }

await seedDemo(async (method, path, body) => {
  const r = await fetch(`${BASE}/api/${path}`, { method, headers: { "content-type": "application/json" }, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r.json();
}, { routineDays: 364 });
console.log("Demo data added.");
