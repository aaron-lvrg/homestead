import { useState } from "react";
import { toast } from "@heroui/react";
import { confirmDelete } from "../../components/ConfirmHost.jsx";
import { useData } from "../../data.jsx";

export function Restore() {
  const { reload } = useData();
  const [busy, setBusy] = useState(false);
  const pick = async (file) => {
    if (!file) return;
    if (!(await confirmDelete(`Replace everything with "${file.name}"?`, "Anything added since that backup will be gone.", "Replace"))) return;
    setBusy(true);
    try {
      const r = await fetch("/api/restore", { method: "POST", headers: { "content-type": "application/json" }, body: await file.text() });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || `Restore failed (${r.status})`);
      await reload();
      toast(`Restored from ${file.name}${body.keptPrivate ? `. ${body.keptPrivate} private item(s) weren't in the file, so they were kept as they are` : ""}`);
    } catch (e) { toast.danger(e.message); } finally { setBusy(false); }
  };
  return (
    <label className={`button button--secondary button--sm cursor-pointer focus-within:outline-2 focus-within:outline-focus ${busy ? "opacity-50 pointer-events-none" : ""}`}>
      {busy ? "Restoring…" : "Choose file"}
      <input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
    </label>
  );
}
