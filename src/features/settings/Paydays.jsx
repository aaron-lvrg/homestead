import { addMonths, dateLabel, isoDate } from "../../../shared/dates.js";
import { DEFAULT_DAY, isCalendarMonths, monthKey, paydayFor, periodLabel } from "../../../shared/paydays.js";
import { REGION } from "../../../shared/format.js";
import { CommitInput } from "../../components/fields.jsx";
import { useData } from "../../data.jsx";
import { Group } from "./Group.jsx";

export function Paydays() {
  const { people, setting, setSetting } = useData();
  // older single-payday settings ({ day }) are shown as person 1's
  const stored = setting("payday", {});
  const paydays = stored.day ? { a: { type: "day", ...stored } } : stored;
  const nextPay = (rule) => {
    const today = isoDate();
    const thisMonth = paydayFor(rule, today.slice(0, 7));
    return thisMonth >= today ? thisMonth : paydayFor(rule, addMonths(today.slice(0, 7), 1));
  };
  return (
    <Group title="Paydays" description="Budget months start on the first payday. Not set = calendar months">
      <div className="flex flex-col gap-4">
        {["a", "b"].map((k) => {
          const rule = paydays[k] || { type: "none" };
          const set = (patch) => setSetting("payday", { a: paydays.a, b: paydays.b, [k]: { ...rule, ...patch } });
          return (
            <div key={k} className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium">{people[k]} is paid</span>
                <select value={rule.type} onChange={(e) => set({ type: e.target.value, ...(e.target.value === "day" && { day: rule.day ?? DEFAULT_DAY }) })}
                  className="picker">
                  <option value="none">Not set</option>
                  <option value="last-working">On the last working day</option>
                  <option value="last-friday">On the last Friday</option>
                  <option value="day">On a set date</option>
                </select>
              </label>
              {rule.type === "day" && (<>
                <label className="flex flex-col gap-1 text-sm w-24">
                  <span className="font-medium">Day</span>
                  <CommitInput label={`${people[k]} payday`} type="number" value={rule.day ?? DEFAULT_DAY}
                    onCommit={(v) => set({ day: Math.min(28, Math.max(1, Math.round(v || 1))) })} />
                </label>
                <label className="flex items-center gap-2 text-sm h-10">
                  <input type="checkbox" role="switch" checked={!!rule.weekend} className="toggle" onChange={(e) => set({ weekend: e.target.checked })} />
                  Earlier if it's a weekend{REGION.uk && " or bank holiday"}
                </label>
              </>)}
              {rule.type !== "none" && (
                <span className="text-xs text-muted h-10 flex items-center tabular-nums">Next: {dateLabel(nextPay(rule))}</span>
              )}
            </div>
          );
        })}
        <p className="text-xs text-muted">
          {isCalendarMonths() ? "Using calendar months."
            : `This month's budget runs ${periodLabel(monthKey())}. Last working day and last Friday move back for bank holidays.`}
        </p>
      </div>
    </Group>
  );
}
