// First-run setup on a new install: names, region, paydays and look, then start empty or with sample data.
// Shown until someone finishes or skips it (the "onboarded" setting). Installs from before this existed already
// have data, so they never see it (see needsWelcome).
import { useEffect, useState } from "react";
import { Button, Input, toast } from "@heroui/react";
import { confirmDelete } from "../../components/ConfirmHost.jsx";
import { useData } from "../../data.jsx";
import { Appearance } from "../settings/Appearance.jsx";
import { Paydays } from "../settings/Paydays.jsx";
import { Region } from "../settings/Region.jsx";
import { isDemoSetting, seedDemo } from "./demo.js";

export const needsWelcome = (db, setting) =>
  !setting("onboarded") && !["budget_months", "bills", "pots", "accounts", "lists", "goals"].some((t) => db[t]?.length);

// Currency for the browser's country. common countries only, everyone else gets USD and can change it on the next screen.
const CURRENCY = { GB: "GBP", US: "USD", CA: "CAD", AU: "AUD", NZ: "NZD", IE: "EUR", DE: "EUR", AT: "EUR", FR: "EUR", ES: "EUR",
  IT: "EUR", NL: "EUR", BE: "EUR", PT: "EUR", FI: "EUR", GR: "EUR", LU: "EUR", CH: "CHF", SE: "SEK", NO: "NOK", DK: "DKK",
  PL: "PLN", CZ: "CZK", JP: "JPY", IN: "INR", ZA: "ZAR", BR: "BRL", MX: "MXN", SG: "SGD", HK: "HKD" };
function guessRegion(lang = navigator.language || "en-GB") {
  let locale = "en-GB";
  try { locale = new Intl.Locale(lang).maximize().toString().replace(/-[A-Z][a-z]{3}(?=-)/, ""); } catch { /* bad tag */ }
  const country = locale.split("-").at(-1);
  return { locale, currency: CURRENCY[country] ?? "USD", uk: country === "GB" };
}

const call = async (method, path, body) => {
  const r = await fetch(`/api/${path}`, { method, headers: { "content-type": "application/json" }, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Request failed (${r.status})`);
  return r.status === 204 ? null : r.json();
};

const STEPS = ["Who's using it", "Money and dates", "Paydays", "How it looks", "Get started"];

export default function Welcome() {
  const { people, setting, setSetting, reload } = useData();
  const [step, setStep] = useState(0);
  const [names, setNames] = useState({ a: people.a === "Person 1" ? "" : people.a, b: people.b === "Person 2" ? "" : people.b });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!setting("region")) setSetting("region", guessRegion()); }, []);

  const saveNames = () => setSetting("people", { ...people, a: names.a.trim() || "Person 1", b: names.b.trim() || "Person 2" });
  const next = () => { if (step === 0) saveNames(); setStep(step + 1); };
  const finish = async (demo) => {
    setBusy(true);
    try {
      if (demo) await seedDemo(call);
      else await setSetting("onboarded", true);
      await reload();
    } catch (e) { toast(e.message); setBusy(false); }
  };

  return (
    <div className="min-h-dvh bg-background px-4 py-10 sm:py-16">
      <div className="mx-auto max-w-2xl flex flex-col gap-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs text-muted">Step {step + 1} of {STEPS.length}</p>
            <h1 className="text-[32px] leading-[1.15]">{step === 0 ? "Welcome to Homestead" : STEPS[step]}</h1>
          </div>
          {step < STEPS.length - 1 && <Button variant="ghost" size="sm" className="text-muted" isDisabled={busy} onPress={() => finish(false)}>Skip setup</Button>}
        </div>
        <div className="flex gap-1.5" aria-hidden>
          {STEPS.map((s, i) => <span key={s} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-accent" : "bg-border"}`} />)}
        </div>

        {step === 0 && (
          <div className="card bg-surface p-6 flex flex-col gap-4" style={{ boxShadow: "var(--surface-shadow)" }}>
            <p className="text-sm text-muted">A money and life planner for a household of one or two. You can change everything here later in Settings.</p>
            {["a", "b"].map((k, i) => (
              <label key={k} className="flex flex-col gap-1 text-sm">
                <span className="font-medium">{i ? "Their name" : "Your name"}</span>
                <Input aria-label={i ? "Their name" : "Your name"} value={names[k]} placeholder={i ? "Leave blank if it's just you" : "e.g. Sam"}
                  onChange={(e) => setNames({ ...names, [k]: e.target.value })} />
              </label>
            ))}
            <p className="text-xs text-muted">Money can belong to either of you or be joint. On your own? Just ignore the second person.</p>
          </div>
        )}
        {step === 1 && <Region />}
        {step === 2 && <Paydays />}
        {step === 3 && <Appearance />}
        {step === 4 && (
          <div className="grid gap-3 sm:grid-cols-2">
            <button type="button" disabled={busy} onClick={() => finish(false)}
              className="card bg-surface p-6 text-left flex flex-col gap-1 hover:ring-2 hover:ring-foreground disabled:opacity-50" style={{ boxShadow: "var(--surface-shadow)" }}>
              <span className="font-medium">Start with a blank slate</span>
              <span className="text-sm text-muted">Go straight to Today and add your own budget, bills and savings.</span>
            </button>
            <button type="button" disabled={busy} onClick={() => finish(true)}
              className="card bg-surface p-6 text-left flex flex-col gap-1 hover:ring-2 hover:ring-foreground disabled:opacity-50" style={{ boxShadow: "var(--surface-shadow)" }}>
              <span className="font-medium">{busy ? "Filling in sample data…" : "Explore with sample data"}</span>
              <span className="text-sm text-muted">Made-up budgets, bills, pots, meals and goals to click around. Clear it with one button when you're ready.</span>
            </button>
          </div>
        )}

        <div className="flex justify-between">
          {step > 0 ? <Button variant="secondary" isDisabled={busy} onPress={() => setStep(step - 1)}>Back</Button> : <span />}
          {step < STEPS.length - 1 && <Button onPress={next}>{step === STEPS.length - 2 ? "Almost done" : "Next"}</Button>}
        </div>
      </div>
    </div>
  );
}

// Shown on every page while the sample data is in. Clearing keeps settings, the routine list and your own meals, and removes the rest (ticks too).
export function DemoBanner() {
  const { db, reload, setting } = useData();
  const [busy, setBusy] = useState(false);
  const clear = async () => {
    if (!(await confirmDelete("Clear the sample data?", "This removes every budget, bill, pot, account, list, goal and to-do, and the sample meals. Your names, settings, routine list and any meals you added stay.", "Clear"))) return;
    const sampleMeals = setting("demo-meals", []);
    setBusy(true);
    try {
      await call("POST", "restore", {
        settings: db.settings.filter((s) => !isDemoSetting(s.id) && !(sampleMeals.length && s.id === "meal-week")), budget_months: [],
        routine_items: db.routine_items, routine_ticks: [], meals: db.meals.filter((m) => !sampleMeals.includes(m.id)),
      });
      await reload();
      toast("Sample data cleared. It's all yours now");
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface px-4 py-3 text-sm">
      <span>You're looking at <b>sample data</b>. Clear it when you're ready to add your own.</span>
      <Button size="sm" variant="secondary" className="w-full sm:w-auto" isPending={busy} onPress={clear}>Clear sample data</Button>
    </div>
  );
}
