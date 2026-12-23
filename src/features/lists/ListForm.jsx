import { useNavigate } from "react-router-dom";
import { currencySymbol } from "../../../shared/format.js";
import { confirmDelete } from "../../components/ConfirmHost.jsx";
import { Field, SelectField } from "../../components/fields.jsx";
import { FormModal } from "../../components/FormModal.jsx";
import { useOwnerOptions } from "../../components/people.jsx";
import { PrivateField, privateValues } from "../../components/privacy.jsx";
import { useData } from "../../data.jsx";

export function ListForm({ editing, onClose, onSaved }) {
  const { db, create, update, remove } = useData();
  const navigate = useNavigate();
  const owners = useOwnerOptions();
  const potOptions = [{ id: "", label: "Not linked" }, ...db.pots.filter((p) => !p.locked).map((p) => ({ id: p.id, label: p.name }))];
  const save = async (v) => {
    const data = privateValues({ ...v, pot_id: v.pot_id || null, archived: v.archived === "yes" });
    if (editing.id) await update("lists", editing.id, data);
    else { const row = await create("lists", data); if (row) onSaved?.(row); }
  };
  return (
    <FormModal isOpen onClose={onClose} title={editing.id ? "Edit list" : "New list"} numbers={["budget"]} onSubmit={save}
      onDelete={editing.id && (async () => {
        if (!(await confirmDelete(`Delete ${editing.name}?`, "All of its items go too. To keep it, mark it Finished instead."))) return false;
        await remove("lists", editing.id);
        navigate("/lists");
        return true;
      })}>
      <Field label="Name" name="name" required defaultValue={editing.name} placeholder="e.g. Christmas 2026" />
      <Field label={`Budget (${currencySymbol()})`} name="budget" type="number" min="0" required defaultValue={editing.budget} />
      <SelectField label="Paid for from pot" name="pot_id" defaultValue={editing.pot_id || ""} options={potOptions} />
      <SelectField label="Whose" name="owner" defaultValue={editing.owner || "joint"} options={owners} />
      <PrivateField editing={editing} />
      {editing.id && <SelectField label="Status" name="archived" defaultValue={editing.archived ? "yes" : "no"}
        options={[{ id: "no", label: "In progress" }, { id: "yes", label: "Finished" }]} />}
    </FormModal>
  );
}
