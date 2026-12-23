import { useEffect, useState } from "react";
import { Button, Input, toast } from "@heroui/react";
import { confirmDelete } from "../../components/ConfirmHost.jsx";
import { CommitInput, Pick } from "../../components/fields.jsx";
import { SettingRow } from "../../components/SettingRow.jsx";
import { useData } from "../../data.jsx";
import { DEFAULT_NAME, useAssistantName } from "../ask/assistantName.js";
import { clearChats } from "../ask/conversation.js";
import { Group } from "./Group.jsx";

// Settings → Data → Ask. The address is checked first, which also gets the list of models to choose from.
export function AiModel() {
  const { setSetting } = useData();
  const name = useAssistantName();
  const [ai, setAi] = useState(null);
  const [open, setOpen] = useState(false); // no sign-in of any kind
  const [form, setForm] = useState(null); // { url, key, found, model } while setting it up
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch("/api/ask").then((r) => (r.ok ? r.json() : null)).then(setAi).catch(() => {});
    fetch("/api/auth-config").then((r) => r.json()).then((c) => setOpen(!c.enabled && !c.proxy)).catch(() => {});
  }, []);
  const call = async (path, method, body) => {
    setBusy(true);
    try {
      const r = await fetch(path, { method, headers: { "content-type": "application/json" }, body: body && JSON.stringify(body) });
      const answer = r.status === 204 ? {} : await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(answer.error || "That didn't work. Try again");
      return answer;
    } catch (e) { setForm((f) => f && { ...f, error: e.message === "Failed to fetch" ? "Can't reach Homestead" : e.message }); return null; }
    finally { setBusy(false); }
  };
  const change = (patch) => setForm((f) => ({ ...f, error: null, ...patch }));
  const connect = async () => {
    change({});
    const found = await call("/api/ask/models", "POST", { url: form.url, key: form.key });
    if (found) change({ found, url: found.url, model: found.models.includes(form.model) ? form.model : found.models.length === 1 ? found.models[0] : "" });
  };
  const save = async () => {
    change({});
    const saved = await call("/api/ask", "PUT", { url: form.url, key: form.key, model: form.model });
    if (saved) { setAi(saved); setForm(null); window.dispatchEvent(new Event("system-changed")); }
  };
  const remove = async () => {
    if (!(await confirmDelete("Remove this model?", "The Ask button goes, and so do the chats saved in this browser. Nothing else changes.", "Remove"))) return;
    if (await call("/api/ask", "DELETE")) { clearChats(); setAi({ on: false }); window.dispatchEvent(new Event("system-changed")); }
    else toast.danger("Couldn't remove the model. Try again");
  };
  if (!ai) return null;
  const host = (url) => { try { return new URL(url).host; } catch { return url; } };
  const where = (home, url) => (home ? "On your own network, so your figures stay at home"
    : `${host(url)} is outside your network. It sees your questions and the figures it looks up`);
  return (
    <Group title={`${name} (your own AI model)`} description="Optional: everything in Homestead works without it. Chat about your home and money with a model you choose. It can look things up but never change them, and private lists and pots stay locked">
      {!form && (
        <div className="flex flex-col">
          {ai.on ? (
            <SettingRow status={ai.home ? "good" : "check"} label={ai.model} hint={where(ai.home, ai.url)}
              action={ai.byEnv ? null : <>
                <Button size="sm" variant="ghost" className="text-danger" isDisabled={busy} onPress={remove}>Remove</Button>
                <Button size="sm" variant="secondary" onPress={() => setForm({ url: ai.url, key: "", model: ai.model, saved: ai.hasKey && ai.url })}>Change</Button>
              </>}>
              {ai.byEnv && <p className="text-xs text-muted mt-1">Set on the server with AI_URL</p>}
              {open && !ai.home && <p className="text-xs text-warning mt-1">Sign-in is off, so anyone who can open Homestead can use this, and a paid service would charge you for it</p>}
            </SettingRow>
          ) : (
            <SettingRow label="No model yet" hint={ai.error ?? "Works with Ollama, LM Studio and most paid services"}
              action={ai.byEnv ? null : <Button size="sm" variant="secondary" onPress={() => setForm({ url: "", key: "", model: "" })}>Set up</Button>} />
          )}
          {ai.on && <SettingRow label="Name" hint="What it's called, for everyone in the house"
            action={<CommitInput label="Assistant's name" value={name} className="w-36" onCommit={(v) => setSetting("assistant-name", v.trim().slice(0, 40) || DEFAULT_NAME)} />} />}
        </div>
      )}
      {form && (
        <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (!busy) (form.found ? form.model.trim() && save() : form.url.trim() && connect()); }}>
          <label className="flex flex-col gap-1.5 text-sm font-medium">Address
            <Input value={form.url} onChange={(e) => change({ url: e.target.value, found: null })} placeholder="http://192.168.1.10:11434" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
            <span className="text-xs text-muted font-normal">Ollama uses port 11434 and LM Studio 1234. Use the computer's address, not localhost, if Homestead runs in Docker</span>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">Key
            <Input type="password" autoComplete="off" value={form.key} onChange={(e) => change({ key: e.target.value, found: null })} placeholder={form.saved && form.saved === form.url ? "Saved. Leave empty to keep it" : "Only if it needs one"} />
          </label>
          {form.found && (
            <>
              {form.found.models.length > 0
                ? <Pick label="Model" value={form.model || null} onChange={(model) => change({ model })} options={form.found.models.map((id) => ({ id, label: id }))} />
                : <label className="flex flex-col gap-1.5 text-sm font-medium">Model
                    <Input value={form.model} onChange={(e) => change({ model: e.target.value })} placeholder="Its exact name" autoCapitalize="none" spellCheck={false} />
                  </label>}
              <p className="text-xs text-muted">It needs to support tools (also called function calling), which is how it looks up your figures. Answers are only as good as the model and what you've put in Homestead, and even a good one gets things wrong sometimes.</p>
              <p className={`text-xs ${form.found.home ? "text-muted" : "text-warning"}`}>{where(form.found.home, form.found.url)}.</p>
            </>
          )}
          {form.error && <p role="alert" className="text-sm text-danger">{form.error}</p>}
          <div className="flex gap-2">
            {form.found ? <Button type="submit" isDisabled={busy || !form.model.trim()}>Save</Button>
              : <Button type="submit" isDisabled={busy || !form.url.trim()}>{busy ? "Connecting…" : "Connect"}</Button>}
            <Button variant="ghost" onPress={() => setForm(null)}>Cancel</Button>
          </div>
        </form>
      )}
    </Group>
  );
}
