// The icon and menu columns are always there, so names and amounts line up all the way down.
export function PhoneRow({ lead, name, sub, amount, note, tone = "", end, className = "", ...button }) {
  return (
    <div className={`sm:hidden flex items-center border-b border-separator ${className}`}>
      {lead}
      <button type="button" className="press flex-1 min-w-0 min-h-14 flex items-center gap-3 py-2 text-left disabled:cursor-default" {...button}>
        <span className="flex-1 min-w-0">
          <span className="block text-[15px] truncate">{name}</span>
          <span className="flex items-center gap-1.5 text-xs text-muted min-w-0">{sub}</span>
        </span>
        <span className="text-right whitespace-nowrap tabular-nums">
          <span className={`block text-[15px] ${tone}`}>{amount}</span>
          {note && <span className="block text-xs text-muted">{note}</span>}
        </span>
      </button>
      <span className="w-9 shrink-0 flex justify-end">{end}</span>
    </div>
  );
}
export const LEAD = "w-7 shrink-0 flex items-center text-muted"; // PhoneRow's icon column
