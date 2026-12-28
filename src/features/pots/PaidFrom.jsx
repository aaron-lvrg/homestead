import { useId, useRef, useState } from "react";
import { Plus } from "@gravity-ui/icons";
import { Button, Input } from "@heroui/react";
import { PALETTE } from "../../../shared/colors.js";
import { potsFor } from "../../../shared/frompot.js";
import { Field, SelectField } from "../../components/fields.jsx";
import { FormModal } from "../../components/FormModal.jsx";
import { Dot } from "../../components/Mark.jsx";
import { useData } from "../../data.jsx";
import { usePotColor } from "../../hooks/usePotColor.js";

const NEW = "new";
const labelOf = (p) => (p.locked ? "Private pot" : p.name || "Untitled pot");

// What the forms save: the pot picked, a new one made on the spot, or null for the account
export function useNewPot() {
  const { db, create } = useData();
  const last = useRef(null); // if saving the form fails after this, trying again uses the same pot
  const make = async (name, owner) => {
    const made = last.current;
    if (made && made.name === name.trim() && made.owner === owner && db.pots.some((p) => p.id === made.id)) return made.id;
    last.current = await create("pots", { name: name.trim(), owner, color: PALETTE[db.pots.length % PALETTE.length].id });
    return last.current.id;
  };
  const potFrom = ({ pot_id, new_pot }, owner) => (pot_id === NEW ? make(new_pot, owner) : pot_id || null);
  return { make, potFrom };
}

// Inside a FormModal. Posts pot_id, and new_pot when "New pot…" is picked. owner: whoever "Whose" is set to right now
export function PaidFromField({ value, owner, hint }) {
  const { db, ownerName } = useData();
  const [was] = useState(owner);
  const pots = potsFor(db.pots, owner, owner === was ? value : null);
  const [picked, setPicked] = useState(value || "");
  return (
    <>
      <SelectField label="Paid from" name="pot_id" defaultValue={value || ""} onChange={setPicked} hint={picked === NEW || pots.some((p) => p.id === picked) ? hint : undefined}
        options={[{ id: "", label: "Account" }, ...pots.map((p) => ({ id: p.id, label: p.owner === owner ? labelOf(p) : `${labelOf(p)} (${ownerName(p.owner)})` })), { id: NEW, label: "New pot…" }]} />
      {picked === NEW && <Field label="New pot's name" name="new_pot" required placeholder="e.g. Subscriptions" />}
    </>
  );
}

// From a budget line's ⋯ menu: pick, and it's saved
export function PaidFromModal({ line, onClose }) {
  const { db, update, ownerName } = useData();
  const { make } = useNewPot();
  const colorOf = usePotColor();
  const pots = potsFor(db.pots, line.owner, line.pot_id);
  const [adding, setAdding] = useState(!pots.length);
  const id = useId();
  const choose = (pot_id) => update("budget_lines", line.id, { pot_id }).finally(onClose);
  const row = "w-full min-h-11 flex items-center gap-3 px-2 rounded-lg text-sm text-left";
  const what = (p) => (<>
    <Dot color={colorOf(p)} />
    <span className="flex-1 min-w-0 truncate">{labelOf(p)}</span>
    {p.owner !== line.owner && <span className="shrink-0 text-xs text-muted">{ownerName(p.owner)}</span>}
  </>);
  return (
    <FormModal isOpen onClose={onClose} title={`Pay ${line.name || "this line"} from a pot`} submitLabel={adding ? "Add pot" : null}
      onSubmit={async ({ name }) => { await update("budget_lines", line.id, { pot_id: await make(name, line.owner) }); }}>
      <ul className="flex flex-col">
        {pots.map((p) => (
          <li key={p.id}>
            {line.pot_id === p.id
              ? <div className={`${row} bg-default/60 font-medium`}>{what(p)}<Button size="sm" variant="danger-soft" aria-label={`Stop paying from ${labelOf(p)}`} onPress={() => choose(null)}>Stop</Button></div>
              : <button type="button" className={`${row} hover:bg-default focus-visible:outline-2 focus-visible:outline-focus`} onClick={() => choose(p.id)}>{what(p)}</button>}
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
