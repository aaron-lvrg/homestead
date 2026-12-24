import { Grip } from "@gravity-ui/icons";
import { Button, toast } from "@heroui/react";
import { ACCOUNT_TYPES, countsInNetWorth, isDebt, latestBalance } from "../../../shared/accounts.js";
import { dateLabel } from "../../../shared/dates.js";
import { money, money0, sum } from "../../../shared/format.js";
import { moveRow } from "../../../shared/order.js";
import { inPeriod, monthKey } from "../../../shared/paydays.js";
import { potBalance } from "../../../shared/pots.js";
import { PhoneSort, SortHeader, sortRows } from "../../components/DataTable.jsx";
import { OwnerChip } from "../../components/people.jsx";
import { Pickable } from "../../components/PickTotal.jsx";
import { Meta, Section } from "../../components/Section.jsx";
import { SortableRows } from "../../components/SortableRows.jsx";
import { useData } from "../../data.jsx";
import { useLineDrag } from "../../hooks/useLineDrag.js";
import { useRemembered } from "../../hooks/useRemembered.js";
import { typeLabel } from "./types.js";

const COLS = "grid grid-cols-[1.75rem_minmax(0,1fr)_auto] sm:grid-cols-[1.75rem_minmax(0,2fr)_minmax(0,1fr)_7rem_9rem] gap-x-2 items-center";
const YOURS = { column: "yours", direction: "ascending" };

// all: every account in your order, closed ones too. accounts: the ones to show, in the same order. more: how many only Everything shows.
export function AccountList({ all, accounts, onOpen, more, onMore }) {
  const { db, update } = useData();
  const [sort, setSort] = useRemembered("account-list", YOURS);
  const bal = (a) => latestBalance(db.account_balances, a.id);
  const worth = (a) => (isDebt(a.type) ? -1 : 1) * Number(bal(a)?.balance ?? 0);
  const yours = sort.column === "yours";
  const sorted = (list) => sortRows(list, sort, {
    name: (a) => a.name.toLowerCase(), type: (a) => ACCOUNT_TYPES.findIndex((t) => t.id === a.type), updated: (a) => bal(a)?.date ?? "", balance: worth,
  });
  const rows = sorted(accounts);
  const place = (id, _, index) => {
    if (rows[index]?.id === id) return; // put back where it was
    const changes = moveRow(sorted(all), rows, id, index);
    const save = (list) => { lift.remember(); list.forEach((c) => update("accounts", c.id, c.patch)); };
    save(changes);
    if (yours) return;
    // Moved while sorted by a column: what's on screen becomes your order, in place of the one you had
    const was = changes.map((c) => ({ id: c.id, patch: { sort: all.find((a) => a.id === c.id).sort } }));
    setSort(YOURS);
    const toastId = toast("Saved this as your order", { timeout: 6000,
      actionProps: { children: "Undo", variant: "secondary", onPress: () => { save(was); setSort(sort); toast.close(toastId); } } });
  };
  const lift = useLineDrag(place);
  const row = (a, handle) => {
    const b = bal(a), setAside = sum(db.pots.filter((p) => p.held_in === a.id).map((p) => potBalance(db.pot_entries, p.id)));
    return (
      <div className={`${COLS} relative min-h-14 py-2.5 border-b border-separator hover:bg-default/40 transition-colors`}>
        <button type="button" {...handle} aria-label={`Move ${a.name || "account"}. Drag, or use the up and down arrow keys`}
          className="relative z-10 touch-none h-11 -my-2 flex items-center rounded-md text-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-focus cursor-grab"><Grip className="size-4" /></button>
        <span className="flex flex-col gap-1 min-w-0">
          {/* the name opens the account, and its ::after makes the whole row do the same */}
          <button type="button" onClick={() => onOpen(a)} className="text-left text-sm font-medium truncate after:absolute after:inset-0 after:rounded-2xl focus-visible:after:outline-2 focus-visible:after:outline-focus">{a.name || "Untitled"}</button>
          <Meta><span className="sm:hidden">{typeLabel(a.type)}</span><OwnerChip owner={a.owner} />{!countsInNetWorth(a) && "Not in net worth"}
            {setAside > 0 && <span className={setAside > (b?.balance ?? 0) ? "text-warning" : ""}>
              {money0(setAside)} set aside in pots{setAside > (b?.balance ?? 0) ? ", more than it holds" : ""}</span>}</Meta>
        </span>
        <span className="hidden sm:block text-sm text-muted">{typeLabel(a.type)}</span>
        <span className={`hidden sm:block text-xs tabular-nums ${b && inPeriod(b.date, monthKey()) ? "text-muted" : "text-warning"}`}>{b ? dateLabel(b.date) : "Never"}</span>
        <span className="relative z-10 justify-self-end pr-1.5"><Pickable id={`account:${a.id}`} name={a.name} amount={worth(a)} className="text-sm font-medium whitespace-nowrap">{isDebt(a.type) && "−"}{money(b?.balance ?? 0)}</Pickable></span>
      </div>
    );
  };
  return (
    <Section title="Accounts" description="Click an account to change its balance, edit, close or delete it. Drag the dots to put them in your own order, which you both see. Click a column heading to sort instead"
      action={!yours && <Button size="sm" variant="ghost" className="-my-1.5" onPress={() => setSort(YOURS)}>Back to your order</Button>}>
      <div>
        <div role="row" className={`max-sm:hidden ${COLS} text-xs text-muted pb-2 border-b border-separator`}>
          <span />
          <SortHeader sort={sort} column="name" onSort={setSort}>Account</SortHeader>
          <SortHeader sort={sort} column="type" onSort={setSort}>Type</SortHeader>
          <SortHeader sort={sort} column="updated" onSort={setSort}>Updated</SortHeader>
          <span className="justify-self-end pr-1.5"><SortHeader sort={sort} column="balance" onSort={setSort} align="right" firstDirection="descending">Balance</SortHeader></span>
        </div>
        <PhoneSort sort={sort} onSort={setSort} options={[["name", "Name"], ["type", "Type"], ["updated", "Updated"], ["balance", "Balance", "descending"]]} />
        <div ref={lift.box}><div data-group="accounts">
          <SortableRows grp="accounts" rows={rows} drag={lift.drag} place={place} start={(a, e) => lift.start({ id: a.id, grp: "accounts" }, e)}>{row}</SortableRows>
        </div></div>
        {more > 0 && <button type="button" onClick={onMore} className="mt-3 min-h-9 text-sm text-accent-ink hover:underline underline-offset-4">Show {more} more in Everything</button>}
      </div>
    </Section>
  );
}
