// Held at module level, like the paydays: DataProvider and the server set it from the "region" setting
export const DEFAULT_REGION = { currency: "GBP", locale: "en-GB", uk: true };
export let REGION = DEFAULT_REGION;
const fmt = {};
export function setRegion(r) {
  const next = { ...DEFAULT_REGION, ...(r || {}) };
  try { new Intl.NumberFormat(next.locale, { style: "currency", currency: next.currency }); } catch { return; } // ignore a bad code
  if (next.currency === REGION.currency && next.locale === REGION.locale && next.uk === REGION.uk) return;
  REGION = next;
  for (const k in fmt) delete fmt[k];
}
export const region = () => REGION;
// Hide amounts: while on, every amount prints as dots. Only ever turned on in the browser (applyLook in hooks/useLook.js)
let hidden = false;
export const hideMoney = (on) => { hidden = on; };
export const money = (n, dp = 2) => hidden ? `${currencySymbol()}••••` : (fmt[dp] ??= new Intl.NumberFormat(REGION.locale,
  { style: "currency", currency: REGION.currency, minimumFractionDigits: dp, maximumFractionDigits: dp })).format(Math.abs(n) * 10 ** dp < 0.5 ? 0 : n || 0); // never "-£0.00"
export const money0 = (n) => money(n, 0);
// "£", "$", "€", "kr"...: for input prefixes and "Amount (£)" labels
export const currencySymbol = () => new Intl.NumberFormat(REGION.locale, { style: "currency", currency: REGION.currency })
  .formatToParts(0).find((p) => p.type === "currency")?.value ?? REGION.currency;
export const sum = (xs, key) => xs.reduce((t, x) => t + (Number(key ? x[key] : x) || 0), 0);
