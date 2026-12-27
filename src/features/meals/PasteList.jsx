import { useState } from "react";
import { readTicked } from "../../../shared/food.js";
import { FormModal } from "../../components/FormModal.jsx";

// For a list that was copied out and ticked off in a notes app. onSave gets the keys to tick and the names to add.
export function PasteList({ items, got, onSave, onClose }) {
  const [text, setText] = useState("");
  const found = readTicked(text, items);
  const keys = found.keys.filter((k) => !got.has(k)), { extras } = found;
  const n = keys.length + extras.length;
  const already = found.keys.length - keys.length;
  return (
    <FormModal isOpen onClose={onClose} title="Paste a ticked list" submitLabel={n ? `Tick off ${n}` : "Tick off"} canSubmit={n > 0} onSubmit={() => onSave(keys, extras)}>
      <label htmlFor="ticked-list" className="text-sm text-muted">In your notes, put a ✅ next to each thing you got. Then copy the whole list and paste it here.</label>
      <textarea id="ticked-list" autoFocus rows={9} value={text} onChange={(e) => setText(e.target.value)} placeholder={"✅ Milk\n✅ Onions ×3\nBread"}
        className="rounded-2xl border border-border bg-field text-field-foreground px-4 py-3 text-base sm:text-sm leading-6" />
      {text.trim() && (
        <div role="status" className="flex flex-col gap-1 text-sm">
          <p>{n ? `${n} to tick off` : already ? "Everything with a ✅ is already ticked off" : "No ✅ found in that yet"}{n > 0 && already > 0 && `, ${already} already done`}</p>
          {extras.length > 0 && <p className="text-muted">Not on your list, so {extras.length === 1 ? "it" : "they"}'ll be added: {extras.join(", ")}</p>}
        </div>
      )}
    </FormModal>
  );
}
