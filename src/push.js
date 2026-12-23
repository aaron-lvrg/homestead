// Notifications on this phone: ask permission, subscribe through the service worker, and tell the server whose phone it is.
const b64ToBytes = (s) => Uint8Array.from(atob((s + "=".repeat((4 - (s.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
// The service worker can fail to start (plain http, some in-app browsers); don't wait for it forever.
const reg = () => Promise.race([navigator.serviceWorker.ready,
  new Promise((_, no) => setTimeout(() => no(new Error("This browser won't run the app's notification helper. Open the app from your home screen on its https:// address")), 4000))]);
const post = async (url, body) => {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Request failed (${r.status})`);
};

export async function currentSub() {
  if (!pushSupported()) return null;
  try { return await (await reg()).pushManager.getSubscription(); } catch { return null; }
}
export async function turnOn(owner) {
  if ((await Notification.requestPermission()) !== "granted") throw new Error("Notifications are blocked. Allow them for this app in your phone's settings");
  const { key } = await (await fetch("/api/push-key")).json();
  const r = await reg();
  const sub = (await r.pushManager.getSubscription()) || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
  await post("/api/push-subscribe", { owner, subscription: sub.toJSON() });
}
export async function turnOff() {
  const sub = await currentSub();
  if (!sub) return;
  await post("/api/push-unsubscribe", { endpoint: sub.endpoint });
  await sub.unsubscribe();
}
export const sendTest = async () => post("/api/push-test", { endpoint: (await currentSub())?.endpoint });
