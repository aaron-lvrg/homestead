// All household data lives in one in-memory store loaded from the API.
// Data is small (hundreds of rows), so we load every table once, and again when the window regains focus or the server says
// another device changed something (see sync.js).
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { toast } from "@heroui/react";
import { colorHex } from "../shared/colors.js";
import { setCheckinDay } from "../shared/dates.js";
import { changeWeek } from "../shared/food.js";
import { setRegion } from "../shared/format.js";
import { byOrder } from "../shared/order.js";
import { personNamed } from "../shared/people.js";
import { monthKey, setPayday } from "../shared/paydays.js";
import { planPots } from "../shared/potplan.js";
import { DEMO } from "./demo/demo.js";
import { SIGNED_OUT } from "./features/signin/Login.jsx";
import { createLoader, createQueue, listen, TAB } from "./sync.js";

const TABLES = ["settings", "budget_months", "budget_lines", "bills", "pots", "pot_entries",
  "accounts", "account_balances", "lists", "list_items", "goals", "spends", "bill_payments", "contributions", "meals", "routine_items", "routine_ticks", "todos"];

const Ctx = createContext(null);
export const useData = () => useContext(Ctx);

// Unlocks are kept in memory only: a refresh, closing the tab or leaving the page locks everything again.
let TOKENS = {};
const readTokens = () => TOKENS;
const writeTokens = (t) => { TOKENS = t; };

async function request(method, url, body) {
  const headers = { "x-unlock": Object.values(readTokens()).join(","), "x-tab": TAB };
  if (body) headers["content-type"] = "application/json";
  const r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20e3) }); // with poor signal a request can hang for minutes, and everything after it waits
  if (r.status === 401) window.dispatchEvent(new Event(SIGNED_OUT));
  if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => ({}))).error || `Request failed (${r.status})`), { status: r.status });
  return r.status === 204 ? null : r.json();
}

const withWeek = (settings, changes) => {
  if (!changes.length) return settings;
  const week = settings.find((s) => s.id === "meal-week") ?? { id: "meal-week", value: {} };
  return [...settings.filter((s) => s.id !== "meal-week"), { ...week, value: changes.reduce(changeWeek, week.value) }];
};

// A save that didn't work is said in a toast that stays until it's closed, or in the form it came from (see FormModal).
const NO_ANSWER = "That may not have saved, as the server didn't answer. Check your connection and try again";
let failure = null; // { id, at }
const failureText = (e) => (e.status ? e.message : NO_ANSWER);
export const clearFailure = () => { if (failure) toast.close(failure.id); failure = null; };
const showFailure = (e) => { clearFailure(); failure = { id: toast.danger(failureText(e), { timeout: 0, actionProps: { children: "OK", variant: "secondary", onPress: clearFailure } }), at: Date.now() }; };
const told = new WeakSet(); // these errors have been shown, so a button that doesn't catch one is fine

const readLocal = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const writeLocal = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

// Deletes wait UNDO_MS before reaching the server so they can be undone from the toast.
// Pending ones are hidden from every reload and flushed if the page is closed meanwhile.
const UNDO_MS = 6000;
const pendingDeletes = new Map(); // "table/id" -> { url, commit }
const isPending = (t, id) => pendingDeletes.has(`${t}/${id}`);
if (typeof window !== "undefined") {
  window.addEventListener("unhandledrejection", (e) => { if (e.reason instanceof Error && told.has(e.reason)) e.preventDefault(); });
  window.addEventListener("pagehide", () => {
    for (const { url } of pendingDeletes.values()) fetch(url, { method: "DELETE", keepalive: true, headers: { "x-unlock": Object.values(readTokens()).join(",") } });
    pendingDeletes.clear();
  });
}

export function DataProvider({ children }) {
  const [db, setDb] = useState(null);
  const [error, setError] = useState(null); // no connection. Goes once there is one
  const [unlocked, setUnlocked] = useState({});
  const [owner, setOwnerState] = useState(() => { const o = readLocal("owner-filter", "all"); return o === "a" || o === "b" ? o : "all"; });

  // Whose device this is: chosen in Settings → Reminders, else the person whose name is on the sign-in. "" = not known
  const [device, setDevice] = useState(() => readLocal("this-phone", ""));
  const [signedIn, setSignedIn] = useState("");
  useEffect(() => {
    const get = (url) => fetch(url).then((r) => (r.ok ? r.json() : null));
    get("/api/auth-config").then((cfg) => (cfg?.enabled && !cfg.proxy ? get("/api/auth/get-session") : null)).then((s) => setSignedIn(s?.user?.name ?? "")).catch(() => {});
  }, []);

  const [{ load, call, week, tokensChanged }] = useState(() => {
    const loader = createLoader(() => Promise.all(TABLES.map((t) => request("GET", `/api/${t}`))), (rows) => {
      const next = Object.fromEntries(TABLES.map((t, i) => [t, rows[i].filter((r) => !isPending(t, r.id))]));
      setDb({ ...next, settings: withWeek(next.settings, queue.waiting) });
      setError(null);
    });
    const load = () => loader.load().catch((e) => setError(`Can't reach the server: ${e.message}`));
    const call = (method, url, body) => (method === "GET" ? request(method, url, body) : loader.save(() => request(method, url, body)));
    const queue = createQueue({ send: (change) => call("POST", "/api/week", change), onSent: load,
      onStuck: () => setError("No connection. Keep this page open and your shopping list changes will be saved when it's back"),
      onRefused: (e) => { showFailure(e); load(); } });
    return { load, call, week: queue, tokensChanged: loader.stale };
  });

  useEffect(() => {
    load();
    const onFocus = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onFocus);
    const stop = DEMO ? () => {} : listen(load);
    return () => { document.removeEventListener("visibilitychange", onFocus); stop(); };
  }, [load]);

  // A save that fails says so, puts the screen right and throws, so whatever was meant to come after it doesn't happen.
  const guard = (fn) => async (...args) => {
    if (failure && Date.now() - failure.at > 1000) clearFailure(); // trying again
    try { return await fn(...args); } catch (e) {
      showFailure(e);
      load();
      const shown = new Error(failureText(e));
      told.add(shown);
      throw shown;
    }
  };

  // Ticking a bill that pays off a debt changes that account's balances on the server, and so can typing one in: fetch them again.
  // Paying for something from a pot does the same to the pot. The save itself has worked by now, so this never fails it.
  const refreshLinked = (t) => fetchLinked(t).catch(load);
  const fetchLinked = async (t) => {
    if (["bill_payments", "spends", "budget_lines"].includes(t) && [...(db?.bills ?? []), ...(db?.budget_lines ?? []).filter((l) => l.grp !== "savings")].some((r) => r.pot_id)) {
      const entries = await call("GET", "/api/pot_entries");
      setDb((d) => ({ ...d, pot_entries: entries.filter((r) => !isPending("pot_entries", r.id)) }));
    }
    if (t !== "bill_payments" && t !== "account_balances") return;
    if (!db?.bills.some((b) => b.debt_id) && !db?.account_balances.some((b) => b.paid != null)) return;
    const rows = await call("GET", "/api/account_balances");
    setDb((d) => ({ ...d, account_balances: rows }));
  };

  const api = useMemo(() => ({
    create: guard(async (t, row) => {
      const saved = await call("POST", `/api/${t}`, row);
      setDb((d) => ({ ...d, [t]: [...d[t], saved] }));
      await refreshLinked(t);
      return saved;
    }),
    // Optimistic: the screen updates instantly, a failure reloads the truth from the server.
    update: guard(async (t, id, patch) => {
      const { password, ...shown } = patch; // a typed password is sent once and never kept on screen
      setDb((d) => ({ ...d, [t]: d[t].map((r) => (r.id === id ? { ...r, ...shown } : r)) }));
      await call("PATCH", `/api/${t}/${encodeURIComponent(id)}`, patch);
      await refreshLinked(t);
      if (patch.password) await lockAll(); // just made private / new password: locked until it's entered
    }),
    // Straight delete with no undo toast, for things undone with one more tap (routine ticks).
    drop: guard(async (t, id) => {
      setDb((d) => ({ ...d, [t]: d[t].filter((r) => r.id !== id) }));
      await call("DELETE", `/api/${t}/${encodeURIComponent(id)}`);
      await refreshLinked(t);
    }),
    // Hidden straight away, deleted for real after a few seconds unless Undo is pressed.
    remove: async (t, id, label) => {
      const row = db?.[t]?.find((r) => r.id === id);
      const key = `${t}/${id}`;
      const url = `/api/${t}/${encodeURIComponent(id)}${row?.locked ? "/forgotten" : ""}`;
      setDb((d) => ({ ...d, [t]: d[t].filter((r) => r.id !== id) }));
      const commit = async () => {
        if (!pendingDeletes.has(key)) return;
        pendingDeletes.delete(key);
        try { await call("DELETE", url); } catch (e) { if (e.status !== 404) showFailure(e); } // 404: the other person got there first
        load(); // picks up rows removed by ON DELETE CASCADE
      };
      pendingDeletes.set(key, { url, commit });
      const timer = setTimeout(commit, UNDO_MS);
      const name = label || row?.name || row?.note || (t === "budget_months" ? "this month's budget" : "item");
      const toastId = toast(`Deleted ${name}`, {
        timeout: UNDO_MS,
        actionProps: {
          children: "Undo", variant: "secondary",
          onPress: () => {
            clearTimeout(timer);
            pendingDeletes.delete(key);
            if (row) setDb((d) => ({ ...d, [t]: [...d[t], row] }));
            toast.close(toastId);
          },
        },
      });
    },
    setSetting: guard(async (id, value) => {
      const exists = db?.settings.some((s) => s.id === id);
      if (exists) {
        setDb((d) => ({ ...d, settings: d.settings.map((s) => (s.id === id ? { ...s, value } : s)) }));
        await call("PATCH", `/api/settings/${id}`, { value: JSON.stringify(value) });
      } else {
        const saved = await call("POST", "/api/settings", { id, value: JSON.stringify(value) });
        setDb((d) => ({ ...d, settings: [...d.settings, saved] }));
      }
    }),
    // The food shop's week: only what's different is sent (see changeWeek), as both of you can be ticking things off at once.
    updateWeek: (change) => { setDb((d) => ({ ...d, settings: withWeek(d.settings, [change]) })); return week.add(change); },
  }), [db, load]);

  const setting = (id, fallback) => db?.settings.find((s) => s.id === id)?.value ?? fallback;
  const people = setting("people", { a: "Person 1", b: "Person 2" });
  setPayday(setting("payday", { day: 1 })); // before children render, so every month calculation uses it
  setRegion(setting("region", null));
  setCheckinDay(setting("reminders", {}).checkinDay);
  const ownerName = (o) => (o === "a" ? people.a : o === "b" ? people.b : "Joint");
  const ownerColor = (o) => (o === "a" ? colorHex(people.aColor, "#5b7fa6") : o === "b" ? colorHex(people.bColor, "#c8553d") : "var(--color-muted)");
  const me = device === "a" || device === "b" ? device : personNamed(signedIn, people);
  const setMe = (o) => { setDevice(o); writeLocal("this-phone", o); };
  const setOwner = (o) => { setOwnerState(o); writeLocal("owner-filter", o); };
  // Owner filter: "all" shows everything; a person sees their own rows plus joint ones.
  const visible = (rows) => (owner === "all" ? rows : rows.filter((r) => r.owner === owner || (owner !== "joint" && r.owner === "joint")));

  // Private lists/pots: unlock one with its password (throws with the server's message if wrong), lock them all again.
  const setTokens = (t) => { writeTokens(t); tokensChanged(); };
  const keepToken = (key, token) => { setTokens({ ...readTokens(), [key]: token }); setUnlocked((u) => ({ ...u, [key]: true })); };
  const unlock = async (table, id, password) => {
    const { token } = await call("POST", "/api/unlock", { table, id, password });
    keepToken(`${table}:${id}`, token);
    await load();
  };
  async function lockAll() { const had = Object.keys(readTokens()).length; setTokens({}); setUnlocked({}); if (had) await load(); }
  const lockItem = async (key) => { const t = { ...readTokens() }; delete t[key]; setTokens(t); setUnlocked((u) => ({ ...u, [key]: false })); await load(); };

  // what the pages see: pots carry their monthly top-up from this period's budget (see planPots), and accounts are in your order
  const view = useMemo(() => db && { ...db, pots: planPots(db, monthKey()), accounts: [...db.accounts].sort(byOrder) }, [db]);
  return (
    <Ctx.Provider value={{ db: view, error, clearError: () => setError(null), reload: load, ...api,
      setting, people, ownerName, ownerColor, owner, setOwner, me, setMe, visible, unlocked, unlock, lockAll, lockItem }}>
      {children}
    </Ctx.Provider>
  );
}
