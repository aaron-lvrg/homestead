import { useId, useState } from "react";
import { Button, Card, Input, Label, Modal, ProgressBar, toast } from "@heroui/react";
import { ChartLine, CircleCheck, Plus, TrashBin } from "@gravity-ui/icons";
import { useData } from "../data.jsx";
import { currencySymbol, PALETTE, isDebt, inPeriod, dateLabel, eta, money, isoDate, monthKey, monthsTo, potBalance, runningSeries, sum } from "../calc.js";
import { Amount, ColorField, Dot, Empty, FilterTabs, Meta, Field, FormModal, OwnerChip, PageHeader, Section, SelectField, Stat, TrendChart, confirmDelete, useEditor, useOwnerOptions, usePotColor, LockButton, LockedCard, PrivateField, privateValues } from "../ui.jsx";

export const TOPUP_NOTE = "Monthly top-up";

// Pots with a monthly amount that haven't had this month's top-up confirmed yet.
export function pendingTopups(db, pots, key = monthKey()) {
  return pots.filter((p) => p.monthly > 0 &&
    !db.pot_entries.some((e) => e.pot_id === p.id && e.note === TOPUP_NOTE && inPeriod(e.date, key)));
}

export function TopupList({ pots }) {
  const { create } = useData();
  const colorOf = usePotColor();
  return (
    <ul className="flex flex-col gap-2">
      {pots.map((p) => (
        <li key={p.id} className="flex items-center justify-between gap-3">
          <span className="text-sm flex items-center gap-2"><Dot color={colorOf(p)} /><span><span className="font-medium tabular-nums">{money(p.monthly)}</span> into {p.name}</span></span>
          <Button size="sm" variant="secondary"
            onPress={() => create("pot_entries", { pot_id: p.id, amount: p.monthly, note: TOPUP_NOTE, date: isoDate() })}>
            <CircleCheck className="size-4" />I've moved it
          </Button>
        </li>
      ))}
    </ul>
  );
}

// One pot's history in a pop-up: its balance over time, and every payment in and out with the running balance.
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
  const bits = [pot.monthly > 0 && `Adding ${money(pot.monthly)}/month${pot.monthly_from_budget ? " from the budget" : ""}`, pot.rate > 0 && `${pot.rate}% interest`].filter(Boolean);
  return bits.length ? `${bits.join(" · ")} · ` : "";
}

// Update a pot: type what the bank shows and it works out the change (interest, a top-up, a withdrawal).
// Or switch to adding / taking out an amount.
function UpdatePot({ pot, balance, onClose }) {
  const { create } = useData();
  const [mode, setMode] = useState("balance"); // balance | in | out
  const [value, setValue] = useState("");
  const id = useId();
  const n = Number(value);
  const change = value === "" || !Number.isFinite(n) ? null : mode === "balance" ? n - balance : mode === "in" ? Math.abs(n) : -Math.abs(n);
  const save = async (v) => {
    if (!change || Math.abs(change) < 0.005) { if (mode === "balance") toast("No change: that's what's already in it"); return; }
    const note = v.note?.trim() || (mode === "balance" ? (change > 0 ? "Balance went up" : "Balance went down") : "");
    await create("pot_entries", { pot_id: pot.id, date: v.date, note, amount: Math.round(change * 100) / 100 });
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
      <Field label="Date" name="date" type="date" required defaultValue={isoDate()} />
      <Field label="Note (optional)" name="note" placeholder={mode === "balance" ? "e.g. Interest" : mode === "in" ? "e.g. Birthday money" : "e.g. Flights"} />
    </FormModal>
  );
}

function PotCard({ pot, onEdit, onMoney }) {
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
        <p className="figure"><Amount>{money(balance)}</Amount></p>
        {pot.target > 0 ? (
          <div className="flex flex-col gap-1">
            <ProgressBar aria-label={`${pot.name} progress`} value={Math.min(100, Math.max(0, (balance / pot.target) * 100))}>
              <Label className="text-sm">Goal {money(pot.target)}</Label>
              <ProgressBar.Output />
              <ProgressBar.Track><ProgressBar.Fill style={{ background: color }} /></ProgressBar.Track>
            </ProgressBar>
            <p className="text-sm text-muted">
              <Adding pot={pot} />
              <span className="text-foreground">{eta(monthsTo(balance, pot.target, pot.monthly, pot.rate))}</span>
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted">{pot.monthly > 0 || pot.rate > 0 ? <Adding pot={pot} /> : "No goal set"}</p>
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

export default function Pots() {
  const { db, create, update, remove, visible, reload } = useData();
  const ed = useEditor();
  const [moving, setMoving] = useState(null); // the pot being updated
  const owners = useOwnerOptions();
  const pots = visible(db.pots);
  const total = sum(pots.map((p) => potBalance(db.pot_entries, p.id)));
  const pending = pendingTopups(db, pots);

  const savePot = async ({ opening, ...form }) => {
    const v = privateValues({ ...form, held_in: form.held_in || null, rate: form.rate === "" ? null : Number(form.rate) });
    if (ed.editing.id) return update("pots", ed.editing.id, v);
    await create("pots", { ...v, opening });
    await reload(); // picks up the starting balance saved with it
  };

  return (
    <>
      <PageHeader title="Savings pots"
        description="A pot is money set aside for something: a holiday, Christmas, an emergency fund. Set a goal and a monthly amount to see when you'll get there.">
        <Button onPress={() => ed.open()}><Plus className="size-4" />New pot</Button>
      </PageHeader>

      {pots.length === 0 ? (
        <Empty title="No pots yet" action={<Button variant="secondary" onPress={() => ed.open()}>Create a pot</Button>}>
          Try an emergency fund (3 months of needs is a common goal), a holiday pot, or a Christmas pot.
        </Empty>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="stat-row grid grid-cols-2 lg:grid-cols-3 gap-6">
            <Stat label="Total in pots" value={money(total)} />
            <Stat label="Going in each month" value={money(sum(pots, "monthly"))} />
            <Stat label="Top-ups to confirm" value={pending.length ? String(pending.length) : "None"} hint={pending.length ? "Tick them off once the money has moved" : "All moved this month"} />
          </div>
          {(() => {
            // everything in the (unlocked) pots over time, beside this month's top-ups
            const open = new Set(pots.filter((p) => !p.locked).map((p) => p.id));
            const series = runningSeries(db.pot_entries.filter((e) => open.has(e.pot_id)));
            const chart = series.length > 1;
            if (!chart && !pending.length) return null;
            return (
              <div className={`grid gap-6 ${chart && pending.length ? "lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)]" : ""}`}>
                {chart && (
                  <Section title="Over time" className="min-w-0">
                    <TrendChart data={series} height={220} headline="In your pots now"
                      series={[{ key: "value", label: "In your pots", color: "var(--color-accent)" }]} />
                  </Section>
                )}
                {pending.length > 0 && (
                  <Section title="This month's top-ups" description="Tick each one off once you've moved the money in your bank">
                    <TopupList pots={pending} />
                  </Section>
                )}
              </div>
            );
          })()}
          <div className="grid gap-6 md:grid-cols-2">
            {pots.map((p) => p.locked ? <LockedCard key={p.id} item={p} kind="pot" />
              : <PotCard key={p.id} pot={p} onEdit={() => ed.open(p)} onMoney={() => setMoving(p)} />)}
          </div>
        </div>
      )}

      {ed.isOpen && (
        <FormModal isOpen onClose={ed.close} title={ed.editing.id ? "Edit pot" : "New pot"} numbers={["target", "monthly", "opening"]}
          onSubmit={savePot}
          onDelete={ed.editing.id && (async () => (await confirmDelete(`Delete the ${ed.editing.name} pot?`,
            "Its history goes too, and any lists or goals using it will be unlinked."))
            && remove("pots", ed.editing.id).then(() => true))}>
          <Field label="Name" name="name" required defaultValue={ed.editing.name} placeholder="e.g. Christmas" />
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Goal (${currencySymbol()})`} name="target" type="number" min="0" defaultValue={ed.editing.target} hint="Leave 0 for no goal" />
            <Field label={`Monthly amount (${currencySymbol()})`} name="monthly" type="number" min="0" defaultValue={ed.editing.own_monthly ?? ed.editing.monthly}
              hint={ed.editing.monthly_from_budget ? `This month's budget puts in ${money(ed.editing.monthly)}, which is used instead` : "Or pick this pot on a Savings line in the budget"} />
          </div>
          <Field label="Interest rate (% a year)" name="rate" type="number" min="0" step="0.01" defaultValue={ed.editing.rate ?? ""}
            hint="For an instant-access or savings pot, e.g. 4.5. Used to work out when you'll reach the goal" />
          {!ed.editing.id && <Field label={`Already in it (${currencySymbol()})`} name="opening" type="number" min="0" defaultValue={0} />}
          <SelectField label="Whose" name="owner" defaultValue={ed.editing.owner || "joint"} options={owners} />
          <PrivateField editing={ed.editing} />
          <SelectField label="Where the money is" name="held_in" defaultValue={ed.editing.held_in || ""}
            options={[{ id: "", label: "A pot in our bank app, e.g. Revolut (counts on its own)" },
              ...db.accounts.filter((a) => !a.archived && !isDebt(a.type)).map((a) => ({ id: a.id, label: `Inside ${a.name}` }))]} />
          <ColorField label="Colour" name="color" defaultValue={ed.editing.color || PALETTE[db.pots.length % PALETTE.length].id} />
        </FormModal>
      )}

      {moving && <UpdatePot pot={moving} balance={potBalance(db.pot_entries, moving.id)} onClose={() => setMoving(null)} />}
    </>
  );
}
