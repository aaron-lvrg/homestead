import http from "node:http";
import { normalize } from "node:path";
import { keyFor } from "./api-keys.js";
import { db, setup } from "./db.js";
import { badAuthBody, clientAddress, crossSite, HEADERS } from "./guard.js";
import { send } from "./http.js";
import { endLive } from "./live.js";
import { metricsAccess, metricsText } from "./metrics.js";
import { checkReminders } from "./reminders.js";
import { api } from "./routes.js";
import { auth, pub, VERSION } from "./services.js";
import { page } from "./static.js";

setInterval(() => checkReminders().catch((e) => console.error("reminders:", e.message)), 5 * 60 * 1000);

setup.release(true); // set up: the next container may start

const server = http.createServer(async (req, res) => {
  try {
    for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v);
    const url = new URL(`http://x${req.url.replace(/^\/+/, "/")}`);
    if (url.pathname.startsWith("/api/auth/") && auth.handler) {
      const bad = badAuthBody(req);
      if (bad) { res.setHeader("connection", "close"); return send(res, bad.code, { error: bad.error }); }
      res.setHeader("cache-control", "no-store");
      req.headers["x-forwarded-for"] = clientAddress(req); // what the sign-in limit goes by
      return await auth.handler(req, res);
    }
    if (url.pathname === "/api/auth-config") return send(res, 200, await auth.config());
    // For Docker's HEALTHCHECK and uptime monitors: no sign-in needed, says nothing about your data.
    if (url.pathname === "/api/health") return db.query("SELECT 1").then(() => send(res, 200, { ok: true }), () => send(res, 503, { ok: false, error: "database unreachable" }));
    if (url.pathname === "/metrics") {
      const code = metricsAccess(req);
      if (code !== 200) return send(res, code, code === 401 ? "Send the METRICS_TOKEN as a bearer token\n" : "Metrics are off\n", "text/plain");
      return send(res, 200, await metricsText({ db, version: VERSION }), "text/plain; version=0.0.4; charset=utf-8");
    }
    // The public API answers to an API key (made in Settings -> API), whatever the sign-in setup.
    if (url.pathname.startsWith("/api/v1") || url.pathname === "/api/mcp") return await pub.handle(req, res, url, await keyFor(req));
    if (url.pathname.startsWith("/api/") && !(await auth.allowed(req))) return send(res, 401, { error: "Sign in first" });
    const foreign = url.pathname.startsWith("/api/") && crossSite(req);
    if (foreign) return send(res, foreign.code, { error: foreign.error });
    if (url.pathname.startsWith("/api/")) return await api(req, res, url.pathname.slice(5).split("/").map(decodeURIComponent));
    const path = normalize(url.pathname).replace(/^(\.\.[/\\])+/, "");
    if (path === "/" || !(await page(req, res, path))) await page(req, res, "/index.html"); // also for the app's own addresses, like /budget
  } catch (e) {
    if (e.code === 413 || e.code === 400) return send(res, e.code, { error: e.message });
    if (e instanceof SyntaxError) return send(res, 400, { error: "invalid JSON" });
    if (e instanceof URIError) return send(res, 400, { error: "bad address" });
    if (e.code === "23505") return send(res, 409, { error: "That's already there. It may have just been added on another device" });
    if (e.code?.startsWith?.("22") || e.code?.startsWith?.("23")) return send(res, 400, { error: e.message }); // pg data/constraint errors
    console.error(e);
    send(res, 500, { error: "server error" });
  }
});
server.listen(process.env.PORT || 3000, () => console.log("listening on", process.env.PORT || 3000));

// docker stop: finish what's being saved, then go. Without this Docker waits ten seconds and kills it.
for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => {
  setTimeout(() => process.exit(0), 5000).unref();
  server.close(() => db.end().finally(() => process.exit(0)));
  endLive();
  server.closeIdleConnections();
});
