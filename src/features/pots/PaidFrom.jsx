import { useId, useState } from "react";
import { Check, Plus } from "@gravity-ui/icons";
import { Button, Input } from "@heroui/react";
import { PALETTE } from "../../../shared/colors.js";
import { Field, SelectField } from "../../components/fields.jsx";
import { FormModal } from "../../components/FormModal.jsx";
import { Dot } from "../../components/Mark.jsx";
import { useData } from "../../data.jsx";
import { usePotColor } from "../../hooks/usePotColor.js";

const NEW = "new";
const accountOf = (owner, people) => (owner === "joint" ? "Joint account" : `${people[owner]}'s account`);

// What the forms save: the pot picked, a new one made on the spot, or null for the account
export function useNewPot() {
  const { db, create } = useData();
  const make = async (name, owner) => (await create("pots", { name: name.trim(), owner, color: PALETTE[db.pots.length % PALETTE.length].id }))?.id ?? null;
  const potFrom = ({ pot_id, new_pot }, owner) => (pot_id === NEW ? make(new_pot, owner) : pot_id || null);
  return { make, potFrom };
}

// Inside a FormModal. Posts pot_id, and new_pot when "New pot…" is picked.
export function PaidFromField({ value, hint }) {
  const { db } = useData();
  const [picked, setPicked] = useState(value || "");
  return (
    <>
      <SelectField label="Paid from" name="pot_id" defaultValue={value || ""} onChange={setPicked} hint={picked ? hint : undefined}
        options={[{ id: "", label: "Account" }, ...db.pots.filter((p) => !p.locked || p.id === value).map((p) => ({ id: p.id, label: p.locked ? "Private pot" : p.name || "Untitled pot" })), { id: NEW, label: "New pot…" }]} />
      {picked === NEW && <Field label="New pot's name" name="new_pot" required placeholder="e.g. Subscriptions" />}
    </>
  );
}

// From a budget line's ⋯ menu: pick, and it's saved
export function PaidFromModal({ line, onClose }) {
  const { db, update, people } = useData();
  const { make } = useNewPot();
  const colorOf = usePotColor();
  const [adding, setAdding] = useState(false);
  const id = useId();
  const choose = async (pot_id) => { await update("budget_lines", line.id, { pot_id }); onClose(); };
  const row = "w-full min-h-11 flex items-center gap-3 px-2 rounded-lg text-sm text-left hover:bg-default focus-visible:outline-2 focus-visible:outline-focus";
  const options = [{ id: null, label: accountOf(line.owner, people) }, ...db.pots.filter((p) => !p.locked).map((p) => ({ id: p.id, label: p.name || "Untitled pot", color: colorOf(p) }))];
  return (
    <FormModal isOpen onClose={onClose} title={`${line.name || "This line"} is paid from`} submitLabel={adding ? "Add pot" : null}
      onSubmit={async ({ name }) => { const made = await make(name, line.owner); if (made) await update("budget_lines", line.id, { pot_id: made }); }}>
      <ul className="flex flex-col">
        {options.map((o) => (
          <li key={o.id ?? "account"}>
            <button type="button" className={row} aria-pressed={(line.pot_id ?? null) === o.id} onClick={() => choose(o.id)}>
              {o.color ? <Dot color={o.color} /> : <span className="size-2" aria-hidden />}
              <span className="flex-1 min-w-0 truncate">{o.label}</span>
              {(line.pot_id ?? null) === o.id && <Check className="size-4" aria-hidden />}
            </button>
          </li>
        ))}
        <li>{adding
          ? <div className="flex flex-col gap-1 px-2 py-2"><label htmlFor={id} className="text-sm font-medium">New pot's name</label>
              <Input id={id} name="name" required autoFocus placeholder={`e.g. ${line.name || "Car"}`} /></div>
          : <Button variant="ghost" size="sm" className="mt-1 text-muted" onPress={() => setAdding(true)}><Plus className="size-4" />New pot</Button>}</li>
      </ul>
      <p className="px-2 text-xs text-muted">On payday you'll be asked to move its money into the pot. It comes back out when you log what you spent.</p>
    </FormModal>
  );
}
