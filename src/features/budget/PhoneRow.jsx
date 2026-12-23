import { pickLook, usePick } from "../../components/PickTotal.jsx";

// The icon and menu columns are always there, so names and amounts line up all the way down.
export function PhoneRow({ lead, name, sub, amount, amountClass = "", note, tone = "", end, className = "", ...button }) {
  return (
    <div className={`@3xl:hidden flex items-center border-b border-separator ${className}`}>
      {lead}
      <button type="button" className="press flex-1 min-w-0 min-h-14 flex items-center gap-3 py-2 text-left disabled:cursor-default" {...button}>
        <span className="flex-1 min-w-0">
          <span className="block text-[15px] truncate">{name}</span>
          <span className="flex items-center gap-1.5 text-xs text-muted min-w-0">{sub}</span>
        </span>
        <span className="text-right whitespace-nowrap tabular-nums">
          <span className={`block text-[15px] ${amountClass || tone}`}>{amount}</span>
          {note && <span className="block text-xs text-muted">{note}</span>}
        </span>
      </button>
      <span className="w-9 shrink-0 flex justify-end">{end}</span>
    </div>
  );
}

// A row whose price can be added up: while that's on, a tap picks it instead of opening it. pick: { id, name, amount }
export function PickRow({ pick, onClick, "aria-label": label, ...row }) {
  const [picked, toggle, on] = usePick(pick.id, pick.amount, pick.name);
  return <PhoneRow {...row} amountClass={on ? `rounded-lg px-1.5 -mr-1.5 transition-colors ${pickLook(picked, on)}` : ""}
    onClick={on ? toggle : onClick} aria-pressed={on ? picked : undefined} aria-label={on ? undefined : label} />;
}
export const LEAD = "w-7 shrink-0 flex items-center text-muted"; // PhoneRow's icon column
