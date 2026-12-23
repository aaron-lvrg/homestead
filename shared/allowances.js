import { isoDate } from "./dates.js";

export const ALLOWANCES = { isa: 20000, lisa: 4000, lisaBonus: 0.25, pension: 60000 };
// Tax year containing `iso`: 6 April to 5 April.
export function taxYear(iso = isoDate()) {
  const y = Number(iso.slice(0, 4));
  const startYear = iso.slice(5) >= "04-06" ? y : y - 1;
  return { start: `${startYear}-04-06`, end: `${startYear + 1}-04-05`, label: `${startYear}/${String(startYear + 1).slice(2)}` };
}
