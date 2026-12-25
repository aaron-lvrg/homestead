import { dateLabel, isoDate } from "../../../shared/dates.js";
import { DEFAULT_REGION, money } from "../../../shared/format.js";
import { Toggle } from "../../components/SettingRow.jsx";
import { useData } from "../../data.jsx";
import { Group } from "./Group.jsx";

// Currency, date format, and the UK-only extras. Installs from before this setting existed stay on GBP / UK.
const LOCALES = ["en-GB", "en-US", "en-IE", "en-CA", "en-AU", "en-NZ", "en-IN", "en-ZA", "de-DE", "de-AT", "de-CH", "fr-FR", "fr-CA",
  "es-ES", "es-MX", "it-IT", "nl-NL", "pt-PT", "pt-BR", "sv-SE", "nb-NO", "da-DK", "fi-FI", "pl-PL", "cs-CZ", "ja-JP"];
const currencies = () => { try { return Intl.supportedValuesOf("currency"); } catch { return ["GBP", "EUR", "USD"]; } };
export function Region() {
  const { setting, setSetting } = useData();
  const reg = { ...DEFAULT_REGION, ...setting("region", {}) };
  const set = (patch) => setSetting("region", { ...reg, ...patch });
  const name = (code) => { try { return new Intl.DisplayNames([code], { type: "language" }).of(code); } catch { return code; } };
  const cur = (code) => { try { return new Intl.DisplayNames([reg.locale], { type: "currency" }).of(code); } catch { return code; } };
  return (
    <Group title="Currency and region" description="How money and dates look">
      <div className="flex flex-col gap-4 text-sm">
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 min-w-0 max-w-full">
            <span className="font-medium">Currency</span>
            <select value={reg.currency} onChange={(e) => set({ currency: e.target.value })} className="picker">
              {currencies().map((c) => <option key={c} value={c}>{c} · {cur(c)}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 min-w-0 max-w-full">
            <span className="font-medium">Number and date format</span>
            <select value={reg.locale} onChange={(e) => set({ locale: e.target.value })} className="picker">
              {[...new Set([reg.locale, ...LOCALES])].map((l) => <option key={l} value={l}>{name(l)} ({l})</option>)}
            </select>
          </label>
        </div>
        <p className="text-xs text-muted tabular-nums">Looks like {money(1234.5)} · {dateLabel(isoDate())}</p>
        <Toggle label="UK extras" hint={'ISA, Lifetime ISA and pension allowances, the April tax year in Insights, and England & Wales bank holidays for "last working day" and "last Friday" paydays'}
          checked={reg.uk} onChange={(uk) => set({ uk })} />
      </div>
    </Group>
  );
}
