// The public demo ("npm run build:demo"): the whole app with no server. Each visitor gets their own sample data, kept in
// their browser, so nobody sees anyone else's changes and nothing is sent anywhere.
export const DEMO = import.meta.env.MODE === "demo"; // false is built into the normal app, which leaves the rest of the demo out
export const HOME = "https://github.com/aaron-lvrg/homestead";

export const KEY = "homestead-demo";
export function resetDemo() {
  window.dispatchEvent(new Event("demo-reset")); // so nothing saves the old data again on the way out
  try { localStorage.removeItem(KEY); } catch { /* private mode: it goes with the page anyway */ }
  window.location.assign("/");
}
