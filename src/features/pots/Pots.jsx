import { useState } from "react";
import { Plus } from "@gravity-ui/icons";
import { Button } from "@heroui/react";
import { isDebt } from "../../../shared/accounts.js";
import { PALETTE } from "../../../shared/colors.js";
import { currencySymbol, money, sum } from "../../../shared/format.js";
import { pendingTopups, potBalance, runningSeries, startsLater } from "../../../shared/pots.js";
import { TrendChart } from "../../components/charts/TrendChart.jsx";
import { confirmDelete } from "../../components/ConfirmHost.jsx";
import { ColorField, Field, SelectField } from "../../components/fields.jsx";
import { FormModal, useEditor } from "../../components/FormModal.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";
import { useOwnerOptions } from "../../components/people.jsx";
import { LockedCard, PrivateField, privateValues } from "../../components/privacy.jsx";
import { Empty, Section } from "../../components/Section.jsx";
import { Stat } from "../../components/Stat.jsx";
import { useData } from "../../data.jsx";
import { PotCard, UpdatePot } from "./PotCard.jsx";
import { TopupList } from "./TopupList.jsx";

export default function Pots() {
  const { db, create, update, remove, visible, reload, owner } = useData();
  const who = owner === "all" ? undefined : owner;
  const ed = useEditor();
  const [moving, setMoving] = useState(null);
  const owners = useOwnerOptions();
  const pots = visible(db.pots);
  const total = sum(pots.map((p) => potBalance(db.pot_entries, p.id)));
  const pending = pendingTopups(db.pot_entries, pots, { who });

  const savePot = async ({ opening, ...form }) => {
    const v = privateValues({ ...form, held_in: form.held_in || null, start_date: form.start_date || null, rate: form.rate === "" ? null : Number(form.rate) });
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
            <Stat label="Going in each month" value={money(sum(pots.map((p) => (startsLater(p) ? 0 : p.monthly) + (p.spending?.total ?? 0))))} />
            <Stat label="Top-ups to confirm" value={pending.length ? String(pending.length) : "None"} hint={pending.length ? "Tick them off once the money has moved" : "All moved this month"} />
          </div>
          {(() => {
            const open = new Set(pots.filter((p) => !p.locked).map((p) => p.id));
            const series = runningSeries(db.pot_entries.filter((e) => open.has(e.pot_id)));
            const chart = series.length > 1;
            if (!chart && !pending.length) return null;
            return (
              <div className={`grid gap-6 ${chart && pending.length ? "lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)]" : ""}`}>
                {chart && (
                  <Section title="Over time" className="min-w-0">
                    <TrendChart data={series} height={220} headline="In your pots now"
                      series={[{ key: "value", label: "In your pots", color: "var(--accent-chart)" }]} />
                  </Section>
                )}
                {pending.length > 0 && (
                  <Section title="This month's top-ups" description="Tick each one off once you've moved the money in your bank">
                    <TopupList pots={pending.filter((p) => !p.locked)} who={who} />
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
          <Field label="Start adding from (optional)" name="start_date" type="date" defaultValue={ed.editing.start_date || ""}
            hint="You won't be asked to move money into it before then, unless that month's budget has a line for it" />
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
