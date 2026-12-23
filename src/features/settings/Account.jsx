import { useEffect, useState } from "react";
import { Button, Input, toast } from "@heroui/react";
import { Reveal } from "../../components/Reveal.jsx";
import { SettingRow } from "../../components/SettingRow.jsx";
import { MAKE_ACCOUNT, post, signOut } from "../signin/Login.jsx";
import { Copyable } from "./Copyable.jsx";
import { Group } from "./Group.jsx";

// Only shown when sign-in is turned on (see auth.js).
export function Account() {
  const [cfg, setCfg] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState(false);
  useEffect(() => {
    fetch("/api/auth-config").then((r) => r.json()).then(setCfg).catch(() => {});
    fetch("/api/system/accounts").then((r) => (r.ok ? r.json() : [])).then(setAccounts).catch(() => {});
  }, []);
  if (cfg?.open) return (
    <Group title="Sign-in" description="Who can open Homestead">
      <SettingRow label="Sign-in is off" hint="Anyone who can open this address can see and change everything. Make the first account, then invite the other person. Every device signs in once"
        action={<Button size="sm" onPress={() => window.dispatchEvent(new Event(MAKE_ACCOUNT))}>Turn on</Button>} />
    </Group>
  );
  if (!cfg?.enabled || cfg.proxy) return null;
  const invite = async () => {
    setBusy(true);
    try {
      const r = await fetch("/api/system/invite", { method: "POST" });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || "Couldn't make a link");
      setLink({ url: `${window.location.origin}/?invite=${body.code}`, days: body.days });
    } catch (e) { toast.danger(e.message); } finally { setBusy(false); }
  };
  const changePassword = async (e) => {
    e.preventDefault();
    const form = e.currentTarget, { current, next } = Object.fromEntries(new FormData(form));
    try {
      await post("change-password", { currentPassword: current, newPassword: next, revokeOtherSessions: true });
      form.reset();
      setChanging(false);
      toast("Password changed. Your other devices need to sign in again");
    } catch (err) { toast.danger(err.message); }
  };
  const field = (label, props) => (
    <label className="flex flex-col gap-1 text-sm"><span className="font-medium">{label}</span><Input aria-label={label} type="password" required {...props} /></label>
  );
  return (
    <Group title="Sign-in" description="Who can open Homestead">
      <div className="flex flex-col">
        {accounts.map((a) => <SettingRow key={a.email} label={a.name} hint={a.email} />)}
        {!cfg.anyone && (
          <SettingRow label="Invite someone" hint="A link that lets one person make an account"
            action={<Button size="sm" variant="secondary" isPending={busy} onPress={invite}>{link ? "Make another" : "Make a link"}</Button>}>
            {link && (
              <div className="flex flex-col gap-2 pt-3">
                <Copyable label="Invite link" text={link.url} />
                <p className="text-xs text-muted">Works once, for {link.days} days. Making another replaces it</p>
              </div>
            )}
          </SettingRow>
        )}
        {cfg.password && (
          <SettingRow label="Password" hint="Changing it signs you out on your other devices"
            action={<Button size="sm" variant={changing ? "ghost" : "secondary"} aria-expanded={changing} onPress={() => setChanging(!changing)}>{changing ? "Cancel" : "Change"}</Button>}>
            <Reveal open={changing}>
              <form onSubmit={changePassword} className="flex flex-col gap-3 pt-4 pb-1 px-1 -mx-1">
                <div className="grid gap-3 sm:grid-cols-2">
                  {field("Current password", { name: "current", autoComplete: "current-password" })}
                  {field("New password", { name: "next", autoComplete: "new-password", minLength: 8, placeholder: "At least 8 characters" })}
                </div>
                <Button type="submit" size="sm" className="self-start">Save password</Button>
              </form>
            </Reveal>
          </SettingRow>
        )}
        <SettingRow label="This device" hint="You stay signed in for 60 days" action={<Button size="sm" variant="secondary" onPress={signOut}>Sign out</Button>} />
      </div>
    </Group>
  );
}
