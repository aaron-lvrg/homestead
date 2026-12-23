import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Input, toast } from "@heroui/react";
import { dateLabel, isoDate } from "../../../shared/dates.js";
import { confirmDelete } from "../../components/ConfirmHost.jsx";
import { DataTable } from "../../components/DataTable.jsx";
import { FilterTabs } from "../../components/FilterTabs.jsx";
import { SettingRow } from "../../components/SettingRow.jsx";
import { Copyable } from "./Copyable.jsx";
import { Group } from "./Group.jsx";

// Settings → Data → AI assistants. The keys themselves are made on the API tab.
export function Mcp() {
  const address = `${window.location.origin}/api/mcp`;
  return (
    <Group title="AI assistants (MCP)" description="Lets Claude and other assistants answer questions with your live numbers">
      <SettingRow label="Assistants sign in with a key" hint="Read only lets one look things up. Read and write also lets it log spends and edit. Private lists and pots stay locked"
        action={<Link to="/settings?tab=api" className="button button--secondary button--sm">Get a key</Link>} />
      <Copyable label="Server address" text={address} />
      <Copyable label="Claude Code: swap in your key, then run it" text={`claude mcp add --transport http homestead ${address} --header "Authorization: Bearer YOUR_KEY"`} />
    </Group>
  );
}

const LASTS = [["30", "30 days"], ["90", "90 days"], ["365", "1 year"], ["never", "Never"]];
const SCOPES = { read: "Read only", write: "Read and write" };
const day = (iso) => dateLabel(isoDate(new Date(iso)));
function KeyExpiry({ at }) {
  if (!at) return <span className="text-muted">Never</span>;
  const left = new Date(at) - Date.now();
  if (left <= 0) return <span className="text-danger">Expired</span>;
  return <span className={left < 14 * 86400e3 ? "text-warning" : "text-muted"}>{day(at)}</span>;
}

export function ApiKeys() {
  const [keys, setKeys] = useState(null);
  const [name, setName] = useState("");
  const [scope, setScope] = useState("read");
  const [lasts, setLasts] = useState("365");
  const [made, setMade] = useState(null);
  const origin = window.location.origin;
  const load = () => fetch("/api/keys").then((r) => r.json()).then(setKeys).catch(() => setKeys([]));
  useEffect(() => { load(); }, []);
  const create = async () => {
    const r = await fetch("/api/keys", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, scope, days: lasts === "never" ? null : Number(lasts) }) });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) return toast.danger(body.error || "Couldn't make a key");
    setMade(body); setName(""); load();
  };
  const revoke = async (k) => {
    if (!(await confirmDelete(`Revoke "${k.name}"?`, "Anything using it stops working straight away.", "Revoke"))) return;
    const r = await fetch(`/api/keys/${k.id}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) return toast.danger(`Couldn't revoke "${k.name}". It still works, so try again`);
    toast(`Revoked "${k.name}"`);
    if (made?.id === k.id) setMade(null);
    load();
  };
  return (<>
    {keys?.length > 0 && (
      <Group wide title="API keys" description="Everything that can reach your numbers from outside the app">
        <DataTable label="API keys" rows={keys}
          columns={[
            { id: "name", label: "Name", sortable: false },
            { id: "scope", label: "Scope", sortable: false, hideOnMobile: true },
            { id: "created", label: "Created", sortable: false, hideOnMobile: true },
            { id: "expires", label: "Expires", sortable: false },
            { id: "revoke", label: <span className="sr-only">Revoke</span>, sortable: false, align: "right" },
          ]}
          renderCell={(k, col) => ({
            name: (
              <span className="flex flex-col gap-0.5 min-w-0">
                <span className="text-sm font-medium break-words">{k.name}</span>
                <span className="text-xs text-muted sm:hidden">{SCOPES[k.scope]} · Made {day(k.created_at)}</span>
                <span className="text-xs text-muted"><code>{k.prefix}…</code> · {k.last_used ? `Used ${day(k.last_used)}` : "Not used yet"}</span>
              </span>
            ),
            scope: <span className="text-sm text-muted whitespace-nowrap">{SCOPES[k.scope]}</span>,
            created: <span className="text-sm text-muted whitespace-nowrap">{day(k.created_at)}</span>,
            expires: <span className="text-sm whitespace-nowrap"><KeyExpiry at={k.expires_at} /></span>,
            revoke: <Button size="sm" variant="ghost" className="text-danger" aria-label={`Revoke ${k.name}`} onPress={() => revoke(k)}>Revoke</Button>,
          })[col]} />
      </Group>
    )}
    <Group title="Make a key" description="For your own scripts, dashboards like Home Assistant, and AI assistants like Claude. Private lists and pots stay locked to every key">
      {made ? (
        <div className="flex flex-col gap-4 rounded-2xl border border-border p-4">
          <p className="text-sm font-medium">Copy “{made.name}” now. You won't be able to see it again</p>
          <Copyable label="Key" text={made.key} />
          <Copyable label="Claude Code: connect it as an MCP server" text={`claude mcp add --transport http homestead ${origin}/api/mcp --header "Authorization: Bearer ${made.key}"`} />
          <Copyable label="Or try it with curl" text={`curl -H "Authorization: Bearer ${made.key}" ${origin}/api/v1/summary`} />
          <Button variant="secondary" className="self-start" onPress={() => setMade(null)}>Done</Button>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <label className="flex flex-col gap-1 text-sm"><span className="font-medium">Name</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Claude, Home Assistant" />
          </label>
          <div className="flex flex-col gap-2 text-sm">
            <span className="font-medium">What it can do</span>
            <FilterTabs label="What the key can do" value={scope} onChange={setScope} options={[["read", "Read only"], ["write", "Read and write"]]} />
            <span className="text-xs text-muted">{scope === "read" ? "Can see your numbers. Best for AI chats and dashboards" : "Can also log spends, tick bills and edit"}</span>
          </div>
          <div className="flex flex-col gap-2 text-sm">
            <span className="font-medium">Stops working after</span>
            <FilterTabs label="Stops working after" value={lasts} onChange={setLasts} options={LASTS} />
          </div>
          <Button className="self-start" onPress={create}>Make a key</Button>
        </div>
      )}
    </Group>
    <Group title="Docs" description="What the API offers">
      <p className="text-sm text-muted">
        Figures at <code>/api/v1/summary</code>, <code>/months/2026-12</code>, <code>/net-worth</code>, <code>/bills/upcoming</code> and <code>/pots</code>,
        and every table at <code>/api/v1/tables/…</code>. The full description is the OpenAPI spec, which tools like Swagger and Postman can open
      </p>
      <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer" className="text-sm underline self-start">Open the OpenAPI spec</a>
    </Group>
  </>);
}
