import webpush from "web-push";
import { db, getSetting, putSetting } from "./db.js";
import { headerText, worthRetrying } from "./guard.js";
import { countFailure } from "./metrics.js";

export async function ntfy(cfg, title, message, path = "/") {
  if (!/^https?:\/\/[^/]+\/[^/]+/.test(cfg?.url || "")) throw new Error("Set an ntfy topic address first, like https://ntfy.sh/your-topic");
  const headers = { Title: headerText(title), Tags: "moneybag" };
  if (/^https?:\/\//.test(cfg.appUrl || "")) headers.Click = cfg.appUrl.replace(/\/$/, "") + path;
  try {
    const r = await fetch(cfg.url, { method: "POST", headers, body: message, signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`ntfy replied ${r.status}`);
  } catch (e) { countFailure("ntfy"); throw e; }
}

// Keys are made once and kept in settings. Needs the app on HTTPS, which phones require for notifications.
export let VAPID = await getSetting("vapid", null);
if (!VAPID) { VAPID = webpush.generateVAPIDKeys(); await putSetting("vapid", VAPID); }
// Returns how many phones got it. If none did and it's worth another go, it throws, so a reminder isn't marked as sent.
export async function push(subs, title, body, path = "/") {
  const cfg = await getSetting("reminders", {});
  // Apple rejects a localhost subject, so use the app's own address when it's set
  const subject = /^https:\/\//.test(cfg.appUrl || "") ? cfg.appUrl : "mailto:reminders@homestead.invalid";
  let sent = 0, retry = null;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify({ title, body, url: path }),
        { vapidDetails: { subject, publicKey: VAPID.publicKey, privateKey: VAPID.privateKey }, TTL: 6 * 3600, timeout: 10000 });
      sent++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await db.query("DELETE FROM push_subs WHERE endpoint = $1", [s.endpoint]); // phone unsubscribed
      else { countFailure("push"); console.error("push:", e.statusCode ?? "", e.body || e.message); }
      if (worthRetrying(e.statusCode)) retry = e;
    }
  }
  if (!sent && retry) throw new Error("no phone could be reached, trying again in a few minutes"); // if one got it, trying again would repeat it there
  return sent;
}
export const subsFor = async (owner) => (await db.query("SELECT * FROM push_subs WHERE owner = $1", [owner])).rows;
