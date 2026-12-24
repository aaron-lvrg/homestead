// Is there a newer Homestead? Asks once a day, or when someone presses Check now, for the latest release and compares it with this version.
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

// Why GitHub (or UPDATE_URL) had no answer, in words for Settings. GitHub says 404 for a private repository as well as for no releases.
export const problemFor = (status) => status === 404 ? "There's no public release to compare with yet"
  : status === 403 || status === 429 ? "GitHub has had too many requests from this address. Try again in an hour" : `The update page replied with an error (${status})`;

const RETRY = 10_000; // pressing the button over and over asks GitHub once every ten seconds at most

export function updateChecker(current, env = process.env, get = fetch) {
  const state = { checked: null, latest: null, error: null };
  const enabled = env.UPDATE_CHECK !== "false";
  let asking = null, tried = -Infinity;
  const ask = async () => {
    try {
      const r = await get(env.UPDATE_URL || RELEASES, { headers: { "user-agent": "Homestead", accept: "application/json" }, signal: AbortSignal.timeout(10000) });
      const latest = r.ok ? readRelease(await r.json().catch(() => null)) : null;
      if (latest) Object.assign(state, { latest, error: null, checked: new Date().toISOString() });
      else state.error = r.ok ? "The reply didn't have a version in it" : problemFor(r.status);
    } catch { state.error = "Couldn't reach the internet from this server"; } // keep what we knew
  };
  const now = () => ({ enabled, checked: state.checked, error: state.error, latest: state.latest,
    available: !!state.latest && newerVersion(state.latest.version, current) });
  // Ask now, sharing one request between everyone waiting. Never asks if the check is off
  now.check = async () => {
    if (enabled && !asking && Date.now() - tried >= RETRY) {
      tried = Date.now();
      asking = ask().finally(() => { asking = null; });
    }
    await asking;
    return now();
  };
  if (enabled) { now.check(); setInterval(now.check, 24 * 3600e3).unref(); }
  return now;
}
