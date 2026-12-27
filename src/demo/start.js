import { version } from "../../package.json";
import { seedDemo } from "../features/welcome/demo.js";
import { KEY } from "./demo.js";
import { createLogin } from "./login.js";
import { createStore } from "./store.js";

const FRESH_DAYS = 14; // the sample data is made around today's date, so after a while away it starts again
const read = () => {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY));
    return kept && Date.now() - kept.used < FRESH_DAYS * 864e5 ? kept.tables : null;
  } catch { return null; }
};

// What the app asks the server for besides its tables. Anything else (Ask, notifications, backups, keys) isn't in the demo.
const FIXED = { system: { version, open: false, ask: false, update: { enabled: false }, backup: null } };

export async function startDemo() {
  let timer = null, over = false;
  const save = () => {
    clearTimeout(timer);
    timer = null;
    if (over) return;
    try { localStorage.setItem(KEY, JSON.stringify({ used: Date.now(), tables: store.tables() })); } catch { /* full or private mode: lasts until the page closes */ }
  };
  let ready = false;
  const saved = read();
  const store = createStore({ saved, onChange: () => { if (ready) { clearTimeout(timer); timer = setTimeout(save, 150); } } });
  if (!saved) {
    store.handle("POST", "settings", { id: "region", value: { locale: "en-GB", currency: "GBP", uk: true } });
    store.handle("POST", "settings", { id: "payday", value: { a: { type: "day", day: 20, weekend: true }, b: { type: "last-working" } } });
    await seedDemo(async (method, path, body) => {
      const r = store.handle(method, path, body);
      if (r.code >= 400) throw new Error(`${method} ${path}: ${r.body.error}`);
      return r.body;
    });
  }
  ready = true;
  save();

  const login = createLogin({ email: import.meta.env.VITE_DEMO_EMAIL, password: import.meta.env.VITE_DEMO_PASSWORD });
  const real = window.fetch.bind(window);
  window.fetch = async (url, options = {}) => {
    if (typeof url !== "string" || !url.startsWith("/api/")) return real(url, options);
    const path = url.slice(5), method = options.method ?? "GET", sent = options.body && JSON.parse(options.body);
    const { code, body } = method === "GET" && FIXED[path] ? { code: 200, body: FIXED[path] } : login(method, path, sent) ?? store.handle(method, path, sent);
    if (options.keepalive) save(); // the page is closing
    return new Response(code === 204 ? null : JSON.stringify(body), { status: code, headers: { "content-type": "application/json" } });
  };
  window.addEventListener("pagehide", () => timer && save());
  window.addEventListener("demo-reset", () => { over = true; });
  window.addEventListener("storage", (e) => { // changed or reset in another tab
    if (e.key !== KEY) return;
    const tables = read();
    if (tables) store.load(tables); else { over = true; window.location.reload(); }
  });
}
