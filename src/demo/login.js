// The demo's sign-in, for showing it to friends before it's public. It's checked in the visitor's browser, so it keeps out
// people who wander in, not anyone determined. There's only sample data behind it.
const NOTE = "This is a demo with made-up data. Sign in with the details you were given.";
const same = (a, b) => String(a ?? "").trim().toLowerCase() === b.trim().toLowerCase();

const browser = { getItem: (k) => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v) }; // looked up each time: it throws if storage is blocked
// Answers what the sign-in page asks the server. No email and password: no sign-in.
export function createLogin({ email, password } = {}, storage = browser) {
  const on = !!(email && password), id = "homestead-demo-login";
  const signedIn = () => { try { return storage.getItem(id) === password; } catch { return false; } }; // a new password asks everyone again
  return (method, path, body) => {
    if (path === "auth-config") return { code: 200, body: on ? { enabled: true, password: true, providers: [], note: NOTE } : { enabled: false } };
    if (!on) return null;
    if (path === "auth/get-session") return { code: 200, body: signedIn() ? { user: { name: "" } } : null };
    if (method !== "POST" || path !== "auth/sign-in/email") return null;
    if (!same(body?.email, email) || body.password !== password) return { code: 401, body: { message: "Invalid email or password" } };
    try { storage.setItem(id, password); } catch { return { code: 400, body: { message: "Your browser is blocking storage, which the demo needs" } }; }
    return { code: 200, body: {} };
  };
}
