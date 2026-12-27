import { useId, useState } from "react";
import { ChartLine, TrashBin } from "@gravity-ui/icons";
import { Button, Card, Input, Label, Modal, ProgressBar, toast } from "@heroui/react";
import { dateLabel, isoDate } from "../../../shared/dates.js";
import { currencySymbol, money, sum } from "../../../shared/format.js";
import { eta, monthsTo, runningSeries, startsLater, startWait } from "../../../shared/pots.js";
import { TrendChart } from "../../components/charts/TrendChart.jsx";
import { Field, SelectField } from "../../components/fields.jsx";
import { FilterTabs } from "../../components/FilterTabs.jsx";
import { FormModal } from "../../components/FormModal.jsx";
import { Dot } from "../../components/Mark.jsx";
import { OwnerChip } from "../../components/people.jsx";
import { Pickable } from "../../components/PickTotal.jsx";
import { LockButton } from "../../components/privacy.jsx";
import { Meta } from "../../components/Section.jsx";
import { Amount } from "../../components/Stat.jsx";
import { useData } from "../../data.jsx";
import { usePotColor } from "../../hooks/usePotColor.js";

function PotHistory({ pot, onClose }) {
  const { db, remove } = useData();
  const color = usePotColor()(pot);
  const entries = db.pot_entries.filter((e) => e.pot_id === pot.id)
    .sort((a, b) => (a.date + a.created_at).localeCompare(b.date + b.created_at));
  const series = runningSeries(entries);
  let run = 0;
  const rows = entries.map((e) => ({ ...e, after: (run += Number(e.amount)) })).reverse(); // newest first
  return (
    <Modal>
      <Modal.Backdrop isOpen onOpenChange={(o) => !o && onClose()}>
        <Modal.Container>
          <Modal.Dialog className="sm:max-w-2xl max-h-[90dvh]">
            <Modal.CloseTrigger />
            <Modal.Header><Modal.Heading className="flex items-center gap-2"><Dot color={color} className="size-2.5" />{pot.name}</Modal.Heading></Modal.Header>
            <Modal.Body className="flex flex-col gap-6 overflow-y-auto">
              {series.length > 1
                ? <TrendChart data={series} height={200} headline="Balance now" series={[{ key: "value", label: "Balance", color }]} />
                : <p className="text-sm text-muted">The chart builds up as money goes in and out.</p>}
              <section className="flex flex-col">
                <h3 className="text-xs font-medium text-muted mb-1">Every payment · {rows.length}</h3>
                {rows.length === 0 ? <p className="text-sm text-muted">Nothing yet</p> : (
                  <ul className="flex flex-col text-sm">
                    {rows.map((e) => (
                      <li key={e.id} className="group flex items-center gap-3 py-2 border-b border-separator last:border-0">
                        <span className="text-xs text-muted tabular-nums w-20 shrink-0">{dateLabel(e.date)}</span>
                        <span className="flex-1 min-w-0 truncate">{e.note || (e.amount >= 0 ? "Added" : "Taken out")}</span>
                        <span className={`tabular-nums whitespace-nowrap ${e.amount >= 0 ? "text-success" : ""}`}>{e.amount >= 0 ? "+" : "−"}{money(Math.abs(e.amount))}</span>
                        <span className="tabular-nums whitespace-nowrap text-muted w-24 text-right hidden sm:inline">{money(e.after)}</span>
                        <Button isIconOnly size="sm" variant="ghost" aria-label={`Remove ${e.note || "payment"} of ${money(Math.abs(e.amount))}`}
                          className="text-muted sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"
                          onPress={() => remove("pot_entries", e.id, `${e.note || "payment"} from ${pot.name}`)}><TrashBin className="size-4" /></Button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

// "Adding £200/month from the budget · 4.5% interest · "
function Adding({ pot }) {
  const bits = [pot.monthly > 0 && `Adding ${money(pot.monthly)}/month${pot.monthly_from_budget ? " from the budget" : startsLater(pot) ? ` from ${dateLabel(pot.start_date)}` : ""}`, pot.rate > 0 && `${pot.rate}% interest`].filter(Boolean);
  return bits.length ? `${bits.join(" · ")} · ` : "";
}

// Update a pot: type what the bank shows and it works out the change (interest, a top-up, a withdrawal).
// Or switch to adding / taking out an amount.
export function UpdatePot({ pot, balance, onClose }) {
  const { create, me, people } = useData();
  const [mode, setMode] = useState("balance"); // balance | in | out
  const [value, setValue] = useState("");
  const id = useId();
  const n = Number(value);
  const change = value === "" || !Number.isFinite(n) ? null : mode === "balance" ? n - balance : mode === "in" ? Math.abs(n) : -Math.abs(n);
  const save = async (v) => {
    if (!change || Math.abs(change) < 0.005) { if (mode === "balance") toast("No change: that's what's already in it"); return; }
    const note = v.note?.trim() || (mode === "balance" ? (change > 0 ? "Balance went up" : "Balance went down") : "");
    await create("pot_entries", { pot_id: pot.id, date: v.date, note, amount: Math.round(change * 100) / 100, paid_by: v.paid_by || (pot.owner === "joint" || mode !== "in" ? null : pot.owner) });
  };
  return (
    <FormModal isOpen onClose={onClose} title={`Update ${pot.name}`} submitLabel="Save" onSubmit={save}>
      <FilterTabs label="How to update it" value={mode} onChange={(m) => { setMode(m); setValue(""); }} className="[&>button]:flex-1 !w-full"
        options={[["balance", "New balance"], ["in", "Put in"], ["out", "Take out"]]} />
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="text-sm font-medium">{mode === "balance" ? `What's in it now (${currencySymbol()})` : `Amount (${currencySymbol()})`}</label>
        <Input id={id} type="number" step="0.01" min={mode === "balance" ? undefined : "0.01"} inputMode="decimal" required autoFocus
          value={value} onChange={(e) => setValue(e.target.value)} placeholder={mode === "balance" ? String(Math.round(balance * 100) / 100) : ""} />
        <span className="text-xs text-muted tabular-nums">
          Was {money(balance)}{change != null && Math.abs(change) >= 0.005
            ? <> · <span className={change > 0 ? "text-success" : "text-foreground"}>{change > 0 ? "+" : "−"}{money(Math.abs(change))}</span> · now {money(balance + change)}</> : ""}
        </span>
      </div>
      {mode === "in" && pot.owner === "joint" && <SelectField label="Who put it in" name="paid_by" defaultValue={me || ""}
        options={[{ id: "a", label: people.a }, { id: "b", label: people.b }, { id: "", label: "Both of you, or neither" }]} />}
      <Field label="Date" name="date" type="date" required defaultValue={isoDate()} />
      <Field label="Note (optional)" name="note" placeholder={mode === "balance" ? "e.g. Interest" : mode === "in" ? "e.g. Birthday money" : "e.g. Flights"} />
    </FormModal>
  );
}

export function PotCard({ pot, onEdit, onMoney }) {
  const { db } = useData();
  const [history, setHistory] = useState(false);
  const entries = db.pot_entries.filter((e) => e.pot_id === pot.id);
  const balance = sum(entries, "amount");
  const color = usePotColor()(pot);
  const heldIn = db.accounts.find((a) => a.id === pot.held_in);
  const last = [...entries].sort((a, b) => (b.date + b.created_at).localeCompare(a.date + a.created_at))[0];
  return (
    <Card className="p-5">
      <Card.Header className="flex-row items-start justify-between gap-2">
        <div className="min-w-0">
          <Card.Title className="truncate text-[15px] font-medium flex items-center gap-2"><Dot color={color} className="size-2.5" />{pot.name}</Card.Title>
          <div className="mt-1"><Meta><OwnerChip owner={pot.owner} />{heldIn ? `In ${heldIn.name}` : "Bank-app pot"}</Meta></div>
        </div>
        <span className="flex gap-1">
          {pot.private && <LockButton itemKey={`pots:${pot.id}`} />}
          <Button size="sm" variant="ghost" onPress={() => setHistory(true)} aria-label={`${pot.name} history`}>
            <ChartLine className="size-4" />History
          </Button>
          <Button size="sm" variant="ghost" onPress={onEdit}>Edit</Button>
        </span>
      </Card.Header>
      <Card.Content className="gap-4">
        <p className="figure"><Pickable id={`pot:${pot.id}`} name={pot.name} amount={balance}><Amount>{money(balance)}</Amount></Pickable></p>
        {pot.target > 0 ? (
          <div className="flex flex-col gap-1">
            <ProgressBar aria-label={`${pot.name} progress`} value={Math.min(100, Math.max(0, (balance / pot.target) * 100))}>
              <Label className="text-sm">Goal {money(pot.target)}</Label>
              <ProgressBar.Output />
              <ProgressBar.Track><ProgressBar.Fill style={{ background: color }} /></ProgressBar.Track>
            </ProgressBar>
            <p className="text-sm text-muted">
              <Adding pot={pot} />
              <span className="text-foreground">{eta(monthsTo(balance, pot.target, pot.monthly, pot.rate, startWait(pot)))}</span>
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted">{pot.monthly > 0 || pot.rate > 0 ? <Adding pot={pot} /> : pot.spending ? null : "No goal set"}</p>
        )}
        {pot.spending && (
          <p className="text-sm text-muted"><span className="tabular-nums text-foreground">{money(pot.spending.total)}</span> this month for {pot.spending.items.map((i) => i.name).join(", ").replace(/, ([^,]*)$/, " and $1")}</p>
        )}
        {last && (
          <p className="text-sm text-muted flex justify-between gap-2">
            <span className="truncate">Last: {last.note || (last.amount >= 0 ? "Added" : "Taken out")} · {dateLabel(last.date)}</span>
            <span className={`tabular-nums whitespace-nowrap ${last.amount >= 0 ? "text-success" : "text-foreground"}`}>{last.amount >= 0 ? "+" : "−"}{money(Math.abs(last.amount))}</span>
          </p>
        )}
        {history && <PotHistory pot={pot} onClose={() => setHistory(false)} />}
      </Card.Content>
      <Card.Footer className="gap-2">
        <Button size="sm" variant="secondary" onPress={onMoney}>Update</Button>
      </Card.Footer>
    </Card>
  );
}
