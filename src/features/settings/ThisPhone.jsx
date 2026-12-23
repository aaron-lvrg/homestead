import { useEffect, useState } from "react";
import { Button } from "@heroui/react";
import { FilterTabs } from "../../components/FilterTabs.jsx";
import { useData } from "../../data.jsx";
import { Group } from "./Group.jsx";
import { currentSub, pushSupported, sendTest, turnOff, turnOn } from "./push.js";

// Notifications are per phone: each one says whose it is, so it only gets the reminders that person chose.
export const readMe = () => { try { return localStorage.getItem("this-phone") || ""; } catch { return ""; } };
export function ThisPhone() {
  const { people } = useData();
  const [me, setMe] = useState(readMe);
  const [on, setOn] = useState(null); // null = still checking
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { currentSub().then((s) => setOn(!!s)).catch(() => setOn(false)); }, []);
  const run = async (fn, ok) => {
    setBusy(true); setMsg(null);
    try { await fn(); if (ok) setMsg({ ok: true, text: ok }); } catch (e) { setMsg({ ok: false, text: e.message }); } finally { setBusy(false); }
  };
  const choose = (o) => {
    setMe(o);
    try { localStorage.setItem("this-phone", o); } catch { /* private mode */ }
    if (on) run(() => turnOn(o), `Now sending ${people[o]}'s reminders here`);
  };
  const ios = /iphone|ipad/i.test(navigator.userAgent) && !window.matchMedia("(display-mode: standalone)").matches;

  return (
    <Group title="Notifications on this phone" description="Reminders arrive like any other app notification">
      {!pushSupported() ? (
        <p className="text-sm text-muted">
          {ios ? "On iPhone, add this app to your Home Screen (Share → Add to Home Screen), open it from there, then come back here."
            : "This browser can't receive notifications. Open the app on its https:// address, or install it to your home screen."}
        </p>
      ) : (
        <div className="flex flex-col gap-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <FilterTabs label="Whose phone this is" value={me} onChange={choose} options={["a", "b"].map((o) => [o, `${people[o]}'s phone`])} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {on ? (<>
              <span className="text-success">On</span>
              <Button size="sm" variant="secondary" isPending={busy} onPress={() => run(sendTest, "Sent. It should pop up in a few seconds")}>Send a test</Button>
              <Button size="sm" variant="ghost" isDisabled={busy} onPress={() => run(async () => { await turnOff(); setOn(false); })}>Turn off</Button>
            </>) : (
              <Button size="sm" isDisabled={!me || on === null} isPending={busy}
                onPress={() => run(async () => { await turnOn(me); setOn(true); }, "Notifications are on for this phone")}>
                Turn on notifications
              </Button>
            )}
            {!me && <span className="text-xs text-muted">Choose whose phone this is first</span>}
          </div>
          {msg && <p className={msg.ok ? "text-success" : "text-danger"}>{msg.text}</p>}
        </div>
      )}
    </Group>
  );
}
