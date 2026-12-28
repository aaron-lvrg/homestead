import { useEffect, useId, useState } from "react";
import { Lock } from "@gravity-ui/icons";
import { Button, Card, Input, Modal } from "@heroui/react";
import { money0 } from "../../shared/format.js";
import { useData } from "../data.jsx";
import { DEMO } from "../demo/demo.js";
import { confirmDelete } from "./ConfirmHost.jsx";
import { Dot } from "./Mark.jsx";
import { Amount } from "./Stat.jsx";

// `await requestUnlock({ table, id, owner })` asks for that item's password; resolves true once unlocked.
let openUnlock = null;
const requestUnlock = (item) => (openUnlock ? new Promise((resolve) => openUnlock({ ...item, resolve })) : Promise.resolve(false));

export function UnlockHost() {
  const { unlock, remove, people } = useData();
  const [req, setReq] = useState(null);
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { openUnlock = (r) => { setPw(""); setErr(""); setReq(r); }; return () => { openUnlock = null; }; }, []);
  const close = (ok) => { req?.resolve(ok); setReq(null); };
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await unlock(req.table, req.id, pw); close(true); } catch (x) { setErr(x.message); setPw(""); } finally { setBusy(false); }
  };
  const kind = req?.table === "pots" ? "pot" : "list";
  const forgotten = async () => {
    const { table, id, owner } = req, name = `${people[owner] ? `${people[owner]}'s` : "the"} private ${kind}`;
    close(false);
    if (await confirmDelete(`Delete ${name}?`, `Everything in it goes, for both of you, without you seeing what it was.`)) remove(table, id, name);
  };
  return (
    <Modal>
      <Modal.Backdrop isOpen={!!req} onOpenChange={(o) => !o && close(false)}>
        <Modal.Container>
          <Modal.Dialog className="sm:max-w-sm">
            <Modal.CloseTrigger />
            <Modal.Header><Modal.Heading>Private {kind}</Modal.Heading></Modal.Header>
            <Modal.Body>
              <form id="unlock-form" onSubmit={submit} className="flex flex-col gap-2">
                <Input aria-label="Password" placeholder="Password" type="password" autoComplete="off" autoFocus
                  value={pw} onChange={(e) => setPw(e.target.value)} />
                {err && <p className="text-sm text-danger">{err}</p>}
                <p className="text-xs text-muted">Stays open on this device until you close the tab or press Lock</p>
                <p className="text-xs text-muted">Forgotten it? The password can't be reset here, but you can <button type="button" onClick={forgotten} className="underline underline-offset-2 text-danger cursor-pointer">delete this {kind}</button></p>
              </form>
            </Modal.Body>
            <Modal.Footer>
              <Button variant="secondary" onPress={() => close(false)}>Cancel</Button>
              <Button type="submit" form="unlock-form" isPending={busy} isDisabled={!pw}>Unlock</Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

// What everyone else sees: a blurred card with only whose it is.
export function LockedCard({ item, kind = "list", className = "" }) {
  const { people, ownerColor } = useData();
  const whose = people[item.owner];
  return (
    <Card className={`p-5 relative overflow-hidden ${className}`}>
      <div aria-hidden className="blur-md select-none pointer-events-none flex flex-col gap-3 opacity-60">
        <p className="text-[15px] font-medium">Something private here</p>
        <p className="figure"><Amount>{money0(0)}</Amount></p>
        <div className="h-1.5 rounded-full bg-default"><div className="h-full w-2/3 rounded-full" style={{ background: ownerColor(item.owner) }} /></div>
      </div>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center p-4">
        <Lock className="size-5 text-muted" aria-hidden />
        <p className="text-sm font-medium flex items-center gap-1.5">{whose && <Dot color={ownerColor(item.owner)} />}Private {kind}{whose && ` · ${whose}`}</p>
        <Button size="sm" variant="secondary" onPress={() => requestUnlock({ table: kind === "pot" ? "pots" : "lists", id: item.id, owner: item.owner })}>Unlock</Button>
      </div>
    </Card>
  );
}

// "Private" + password, for a list or pot form. New: tick and choose a password. Existing private: optionally change it,
// or untick to make it visible to everyone again.
export function PrivateField({ editing }) {
  const id = useId();
  const [on, setOn] = useState(!!editing.private);
  if (DEMO) return null; // the password is checked by the server
  return (
    <div className="flex flex-col gap-2 rounded-md bg-default px-3 py-2.5">
      <label htmlFor={id} className="flex items-start gap-3 text-sm">
        <input id={id} type="checkbox" name="private" checked={on} onChange={(e) => setOn(e.target.checked)} className="size-4 mt-0.5 accent-[var(--accent)]" />
        <span><span className="font-medium">Private</span>
          <span className="block text-xs text-muted">Hidden behind a password, so only people who know it can see the name, amounts and contents. Good for presents</span></span>
      </label>
      {on && (
        <Input name="password" type="password" autoComplete="new-password" aria-label="Password"
          placeholder={editing.private ? "New password (leave blank to keep it)" : "Choose a password (6+ characters)"}
          minLength={editing.private ? undefined : 6} required={!editing.private} />
      )}
    </div>
  );
}

export function privateValues(v) {
  const out = { ...v, private: v.private === "on" };
  if (!out.private || !v.password) delete out.password;
  return out;
}

export function LockButton({ itemKey }) {
  const { lockItem } = useData();
  return (
    <Button size="sm" variant="ghost" onPress={() => lockItem(itemKey)} aria-label="Lock this again">
      <Lock className="size-4" />Lock
    </Button>
  );
}
