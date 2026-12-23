import { addDays, isoDate } from "../../../shared/dates.js";

export const pct = (x) => `${Math.round(x * 100)}%`;
export const monthDays = (ym) => {
  const out = [];
  for (let d = `${ym}-01`; d.startsWith(ym); d = addDays(d, 1)) out.push(d);
  return out;
};
export const shiftMonth = (ym, n) => { const d = new Date(`${ym}-15T12:00:00`); d.setMonth(d.getMonth() + n); return isoDate(d).slice(0, 7); };
