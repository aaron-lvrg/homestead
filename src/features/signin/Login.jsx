// Sign-in gate, for every install unless it's switched off or from before sign-in was on (see auth.js); then the app renders straight away.
import { useEffect, useState } from "react";
import { Button, Input, Spinner } from "@heroui/react";
import { Mark } from "../../components/Mark.jsx";
import { forgetChats } from "../ask/chats.js";

export const SIGNED_OUT = "signed-out"; // data.jsx fires this on a 401
export const MAKE_ACCOUNT = "make-account"; // Settings and Today fire this on an install that's still open
// An invite link is /?invite=<code>. The cookie carries it through Google and the like, which come back on a different address.
const invite = new URLSearchParams(window.location.search).get("invite")?.replace(/[^\w-]/g, "") || null;
if (invite) document.cookie = `homestead-invite=${invite}; path=/; max-age=3600; samesite=lax`;
export const post = async (path, body) => {
  const r = await fetch(`/api/auth/${path}`, { method: "POST", headers: { "content-type": "application/json", ...(invite && { "x-invite": invite }) }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.message || data.error || `Sign-in failed (${r.status})`);
  return data;
};
export const signOut = async () => { await post("sign-out", {}).catch(() => {}); forgetChats(); window.location.reload(); }; // whoever signs in next on this browser shouldn't read your chats

export default function AuthGate({ children }) {
  const [state, setState] = useState(null); // { cfg, ok }
  const [making, setMaking] = useState(false);
  useEffect(() => {
    const check = async () => {
      // no answer isn't a yes: the app then shows its own "can't reach the server"
      const cfg = await fetch("/api/auth-config").then((r) => r.json()).catch(() => ({ enabled: false }));
      const ok = !cfg.enabled || cfg.proxy || !!(await fetch("/api/auth/get-session").then((r) => r.json()).catch(() => null));
      setState({ cfg, ok });
    };
    check();
    const make = () => setMaking(true);
    window.addEventListener(SIGNED_OUT, check); // signed out, or someone just turned sign-in on
    window.addEventListener(MAKE_ACCOUNT, make);
    return () => { window.removeEventListener(SIGNED_OUT, check); window.removeEventListener(MAKE_ACCOUNT, make); };
  }, []);
  if (!state) return <div className="min-h-dvh grid place-items-center bg-background"><Spinner /></div>;
  if (making) return <Login cfg={{ ...state.cfg, setup: true }} onCancel={() => setMaking(false)} />;
  return state.ok ? children : <Login cfg={state.cfg} />;
}

const TextField = ({ label, hint, ...props }) => (
  <label className="flex flex-col gap-1 text-sm">
    <span className="font-medium">{label}</span>
    <Input aria-label={label} {...props} />
    {hint && <span className="text-xs text-muted">{hint}</span>}
  </label>
);

function Login({ cfg, onCancel }) {
  const mayJoin = cfg.setup || !!invite || cfg.anyone;
  const [mode, setMode] = useState(cfg.setup || invite ? "up" : "in"); // in | up
  const [msg, setMsg] = useState(window.location.search.includes("error=") ? "That sign-in didn't work. Is this email allowed here?" : null);
  const [busy, setBusy] = useState(false);
  const run = async (fn) => { setBusy(true); setMsg(null); try { await fn(); } catch (e) { setMsg(e.message); setBusy(false); } };
  const submit = (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    run(async () => {
      await post(mode === "in" ? "sign-in/email" : "sign-up/email", mode === "in" ? f : { ...f, name: f.name || f.email.split("@")[0] });
      window.location.replace("/");
    });
  };
  const social = (provider) => run(async () => {
    const { url } = await post("sign-in/social", { provider, callbackURL: "/", errorCallbackURL: "/?error=1" });
    window.location.href = url;
  });
  const [title, intro] = mode === "in" ? ["Welcome back", "Sign in to your household"]
    : cfg.setup ? ["Create your account", "This is the first one. After this, only people you invite can get in"]
    : ["Join your household", "Make your own account to share the budget"];

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <header className="px-4 sm:px-10 pt-[env(safe-area-inset-top)] border-b border-separator sidebar-tint">
        <div className="h-14 flex items-center justify-between">
          <span className="flex items-center gap-2.5 font-display text-lg font-medium"><Mark className="w-6 shrink-0" />Homestead</span>
          {onCancel && <Button size="sm" variant="ghost" isDisabled={busy} onPress={onCancel}>Cancel</Button>}
        </div>
      </header>
      <main className="flex-1 w-full max-w-sm mx-auto px-4 py-10 sm:py-20 flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-[32px] leading-[1.15]">{title}</h1>
          <p className="text-[15px] text-muted">{intro}</p>
        </div>
        {msg && <p role="alert" className="rounded-2xl bg-danger-soft text-danger-soft-foreground px-4 py-3 text-sm">{msg}</p>}
        {cfg.password && (
          <form key={mode} onSubmit={submit} className="flex flex-col gap-4">
            {mode === "up" && <TextField label="Your name" name="name" autoComplete="name" />}
            <TextField label="Email" name="email" type="email" autoComplete="email" required hint={mode === "up" ? "Only for signing in. Nothing gets sent to it" : null} />
            <TextField label="Password" name="password" type="password" minLength={mode === "up" ? 8 : undefined} required
              autoComplete={mode === "in" ? "current-password" : "new-password"} hint={mode === "up" ? "At least 8 characters" : null} />
            <Button type="submit" isPending={busy} className="w-full mt-2">{mode === "in" ? "Sign in" : "Create account"}</Button>
          </form>
        )}
        {cfg.password && cfg.providers.length > 0 && (
          <div className="flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-separator" />or<span className="h-px flex-1 bg-separator" /></div>
        )}
        {cfg.providers.length > 0 && (
          <div className="flex flex-col gap-2">
            {cfg.providers.map((p) => (
              <Button key={p.id} variant="secondary" className="w-full" isDisabled={busy} onPress={() => social(p.id)}>Continue with {p.name}</Button>
            ))}
          </div>
        )}
        {cfg.note ? <p className="text-xs text-muted">{cfg.note}</p> : cfg.password && !cfg.setup && (mayJoin ? (
          <Button variant="ghost" size="sm" className="self-center text-muted" onPress={() => { setMode(mode === "in" ? "up" : "in"); setMsg(null); }}>
            {mode === "in" ? "Create an account" : "I already have an account"}
          </Button>
        ) : <p className="text-xs text-muted">New here? Ask someone in your household for an invite link. They can make one in Settings.</p>)}
      </main>
    </div>
  );
}
