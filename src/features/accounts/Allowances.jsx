import { useState } from "react";
import { Plus, TrashBin } from "@gravity-ui/icons";
import { Button, Modal, ProgressBar } from "@heroui/react";
import { ALLOWANCES, taxYear } from "../../../shared/allowances.js";
import { dateLabel, daysBetween, isoDate } from "../../../shared/dates.js";
import { currencySymbol, money, money0, sum } from "../../../shared/format.js";
import { Field, SelectField } from "../../components/fields.jsx";
import { FormModal } from "../../components/FormModal.jsx";
import { Dot } from "../../components/Mark.jsx";
import { Section } from "../../components/Section.jsx";
import { useData } from "../../data.jsx";

const WRAPPERS = ["isa", "lisa", "pension"];

function Bar({ label, used, limit, color }) {
  const over = used > limit;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex justify-between gap-3 text-sm">
        <span>{label}</span>
        <span className={`tabular-nums ${over ? "text-danger" : ""}`}>{money0(used)} <span className="text-muted">of {money0(limit)}</span></span>
      </div>
      <ProgressBar aria-label={`${label}: ${money0(used)} of ${money0(limit)}`} value={Math.min(100, (used / limit) * 100)} color={over ? "danger" : "accent"} size="sm">
        <ProgressBar.Track><ProgressBar.Fill style={color && !over ? { background: color } : undefined} /></ProgressBar.Track>
      </ProgressBar>
    </div>
  );
}

// Pop-up from the Net worth page (UK only): this tax year's ISA, LISA and pension use.
export function AllowancesModal({ onClose }) {
  return (
    <Modal>
      <Modal.Backdrop isOpen onOpenChange={(o) => !o && onClose()}>
        <Modal.Container>
          <Modal.Dialog className="sm:max-w-3xl max-h-[90dvh]">
            <Modal.CloseTrigger />
            <Modal.Header><Modal.Heading>ISA & pension allowances</Modal.Heading></Modal.Header>
            <Modal.Body className="overflow-y-auto">
              <Allowances flat />
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

export default function Allowances({ flat = false }) {
  const { db, create, remove, people, ownerColor } = useData();
  const [adding, setAdding] = useState(false);
  const ty = taxYear();
  const accounts = db.accounts.filter((a) => WRAPPERS.includes(a.type) && !a.archived);
  if (accounts.length === 0) return null;
  const inYear = db.contributions.filter((c) => c.date >= ty.start && c.date <= ty.end);
  const paid = (owner, types) => sum(inYear.filter((c) => {
    const a = db.accounts.find((x) => x.id === c.account_id);
    return a && a.owner === owner && types.includes(a.type);
  }), "amount");
  const recent = [...inYear].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);

  return (
    <Section title={`Tax year ${ty.label} allowances`} className={flat ? "!p-0 !shadow-none !bg-transparent" : ""}
      description={`6 April to 5 April. ${daysBetween(isoDate(), ty.end)} days left to use this year's allowances`}
      action={<Button size="sm" variant="secondary" onPress={() => setAdding(true)}><Plus className="size-4" />Log a payment in</Button>}>
      <div className="grid gap-6 md:grid-cols-2">
        {["a", "b"].map((k) => {
          const isa = paid(k, ["isa", "lisa"]);
          const lisa = paid(k, ["lisa"]);
          const pension = paid(k, ["pension"]);
          const hasLisa = accounts.some((a) => a.owner === k && a.type === "lisa");
          return (
            <div key={k} className="flex flex-col gap-4">
              <p className="text-sm font-medium flex items-center gap-2"><Dot color={ownerColor(k)} />{people[k]}</p>
              <Bar label="ISA allowance" used={isa} limit={ALLOWANCES.isa} color={ownerColor(k)} />
              {hasLisa && (
                <div className="flex flex-col gap-1">
                  <Bar label="Lifetime ISA" used={lisa} limit={ALLOWANCES.lisa} color={ownerColor(k)} />
                  <p className="text-xs text-muted">
                    Government bonus earned: <span className="text-foreground tabular-nums">{money(Math.min(lisa, ALLOWANCES.lisa) * ALLOWANCES.lisaBonus)}</span>
                    {lisa < ALLOWANCES.lisa && <> · put in {money0(ALLOWANCES.lisa - lisa)} more for the full {money0(ALLOWANCES.lisa * ALLOWANCES.lisaBonus)}</>}
                  </p>
                </div>
              )}
              {pension > 0 && <p className="text-xs text-muted">Pension paid in: <span className="text-foreground tabular-nums">{money(pension)}</span> of the {money0(ALLOWANCES.pension)} annual allowance</p>}
            </div>
          );
        })}
      </div>
      {recent.length > 0 && (
        <ul className="flex flex-col text-sm border-t border-separator pt-2">
          {recent.map((c) => {
            const a = db.accounts.find((x) => x.id === c.account_id);
            return (
              <li key={c.id} className="group flex items-center justify-between gap-3 py-1.5">
                <span className="min-w-0 truncate"><span className="tabular-nums text-xs text-muted mr-2">{dateLabel(c.date)}</span>{a?.name}{c.note && <span className="text-muted"> · {c.note}</span>}</span>
                <span className="flex items-center gap-1">
                  <span className="tabular-nums">{money(c.amount)}</span>
                  <Button isIconOnly size="sm" variant="ghost" aria-label={`Remove payment of ${money(c.amount)}`}
                    className="text-muted sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                    onPress={() => remove("contributions", c.id, `${money(c.amount)} payment${a ? ` into ${a.name}` : ""}`)}><TrashBin className="size-4" /></Button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {adding && (
        <FormModal isOpen onClose={() => setAdding(false)} title="Log a payment in" submitLabel="Save" numbers={["amount"]}
          onSubmit={(v) => create("contributions", v)}>
          <p className="text-sm text-muted">Money you paid into an ISA or pension. Only payments count towards allowances, not growth.</p>
          <SelectField label="Account" name="account_id" defaultValue={accounts[0].id}
            options={accounts.map((a) => ({ id: a.id, label: a.name }))} />
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Amount (${currencySymbol()})`} name="amount" type="number" min="0.01" required />
            <Field label="Date" name="date" type="date" required defaultValue={isoDate()} />
          </div>
          <Field label="Note (optional)" name="note" placeholder="e.g. Monthly standing order" />
        </FormModal>
      )}
    </Section>
  );
}
