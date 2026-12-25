import { isoDate } from "../../../shared/dates.js";
import { money } from "../../../shared/format.js";
import { TOPUP_NOTE } from "../../../shared/pots.js";
import { Dot } from "../../components/Mark.jsx";
import { MovedButton } from "../../components/MovedButton.jsx";
import { Pickable } from "../../components/PickTotal.jsx";
import { useData } from "../../data.jsx";
import { usePotColor } from "../../hooks/usePotColor.js";

// pots: from pendingTopups. who: the person it was worked out for, if it was
export function TopupList({ pots, who }) {
  const { create } = useData();
  const colorOf = usePotColor();
  return (
    <ul className="flex flex-col gap-2">
      {pots.map((p) => (
        <li key={p.id} className="flex items-center justify-between gap-3">
          <span className="text-sm flex items-center gap-2 min-w-0"><Dot color={colorOf(p)} />
            <span className="min-w-0">
              <span className="block"><Pickable id={`topup:${p.id}`} name={`${p.name} top-up`} amount={p.left} className="font-medium !-ml-1 !-mr-0.5">{money(p.left)}</Pickable> into {p.name}</span>
              {p.moved > 0 && <span className="block text-xs text-muted">{money(p.moved)} of {money(p.due)} already in</span>}
            </span>
          </span>
          <MovedButton what={p.name} onPress={() => create("pot_entries", { pot_id: p.id, amount: p.left, note: TOPUP_NOTE, date: isoDate(), paid_by: who ?? (p.owner === "joint" ? null : p.owner) })} />
        </li>
      ))}
    </ul>
  );
}
