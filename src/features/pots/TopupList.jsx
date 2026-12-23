import { CircleCheck } from "@gravity-ui/icons";
import { Button } from "@heroui/react";
import { isoDate } from "../../../shared/dates.js";
import { money } from "../../../shared/format.js";
import { inPeriod, monthKey } from "../../../shared/paydays.js";
import { Dot } from "../../components/Mark.jsx";
import { Pickable } from "../../components/PickTotal.jsx";
import { useData } from "../../data.jsx";
import { usePotColor } from "../../hooks/usePotColor.js";

const TOPUP_NOTE = "Monthly top-up";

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
          <span className="text-sm flex items-center gap-2"><Dot color={colorOf(p)} /><span><Pickable id={`topup:${p.id}`} name={`${p.name} top-up`} amount={Number(p.monthly)} className="font-medium !-ml-1 !-mr-0.5">{money(p.monthly)}</Pickable> into {p.name}</span></span>
          <Button size="sm" variant="secondary"
            onPress={() => create("pot_entries", { pot_id: p.id, amount: p.monthly, note: TOPUP_NOTE, date: isoDate() })}>
            <CircleCheck className="size-4" />I've moved it
          </Button>
        </li>
      ))}
    </ul>
  );
}
