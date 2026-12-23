// Is there a newer Homestead? Asks once a day for the latest release and compares it with this version.
//   UPDATE_CHECK=false   never ask
//   UPDATE_URL           where to ask, if not GitHub: JSON with { "version": "1.2.0", "url": "https://…" } (GitHub's own shape works too)
// Nothing about you or your install is sent, only an ordinary web request.
import { newerVersion } from "../shared/status.js";

const RELEASES = "https://api.github.com/repos/aaron-lvrg/homestead/releases/latest";

// { version, url } from either shape, or null if it isn't a release. The url becomes a link, so only https counts.
export function readRelease(body) {
  const version = String(body?.version ?? body?.tag_name ?? "").replace(/^v/, "");
  const url = String(body?.url && body?.version ? body.url : body?.html_url ?? "");
  return /^\d+\.\d+\.\d+$/.test(version) ? { version, url: /^https:\/\//.test(url) ? url : null } : null;
}

export function updateChecker(current, env = process.env) {
  const state = { checked: null, latest: null, error: null };
  const enabled = env.UPDATE_CHECK !== "false";
  const check = async () => {
    try {
      const r = await fetch(env.UPDATE_URL || RELEASES, { headers: { "user-agent": "Homestead", accept: "application/json" }, signal: AbortSignal.timeout(10000) });
      const latest = r.ok ? readRelease(await r.json()) : null;
      if (!latest) throw new Error(r.ok ? "no version in the reply" : `replied ${r.status}`);
      Object.assign(state, { latest, error: null, checked: new Date().toISOString() });
    } catch (e) { state.error = e.message; } // no internet, or no release yet: keep what we knew
  };
  if (enabled) { check(); setInterval(check, 24 * 3600e3).unref(); }
  return () => ({ enabled, checked: state.checked, error: state.error, latest: state.latest,
    available: !!state.latest && newerVersion(state.latest.version, current) });
}
