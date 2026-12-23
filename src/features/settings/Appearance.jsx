import { FilterTabs } from "../../components/FilterTabs.jsx";
import { setLook, useLook } from "../../hooks/useLook.js";
import { Group } from "./Group.jsx";

// Accents: [value, name, colour], in the order they show. index.css has the exact shades for light and dark. Blue is saved as "navy" from before
const ACCENTS = [["navy", "Blue", "#3aa6e0"], ["indigo", "Indigo", "#5767e9"], ["violet", "Violet", "#b9a0ff"], ["rose", "Rose", "#ff8aa0"], ["tangerine", "Tangerine", "#ff9d5c"],
  ["gold", "Gold", "#f2c75c"], ["green", "Green", "#78d493"], ["teal", "Teal", "#5fd6cc"], ["graphite", "Graphite", "#b8bdc9"]];

// All per device (saved in the browser).
export function Appearance() {
  const look = useLook();
  return (
    <Group title="Appearance" description="Just for this device">
      <div className="flex flex-col gap-6 text-sm">
        <div className="flex flex-col gap-2">
          <span className="font-medium">Theme</span>
          <FilterTabs label="Theme" value={look.mode} onChange={(v) => setLook({ mode: v })}
            options={[["system", "Match device"], ["light", "Light"], ["dark", "Dark"]]} />
        </div>
        <div className="flex flex-col gap-2">
          <span className="font-medium">Accent colour</span>
          <div className="grid grid-cols-5 sm:grid-cols-9 gap-y-3 justify-items-center" role="radiogroup" aria-label="Accent colour">
            {ACCENTS.map(([v, name, colour]) => (
              <button key={v} type="button" role="radio" aria-checked={look.base === v} onClick={() => setLook({ base: v })}
                className={`group w-14 flex flex-col items-center gap-1.5 text-xs outline-none ${look.base === v ? "font-medium" : "text-muted hover:text-foreground"}`}>
                <span aria-hidden className={`size-10 swatch ring-offset-2 ring-offset-background group-focus-visible:ring-2 group-focus-visible:ring-focus ${look.base === v ? "ring-2 ring-foreground" : ""}`}
                  style={{ background: colour }} />
                {name}
              </button>
            ))}
          </div>
          <span className="text-xs text-muted">For buttons, ticks and charts. Everything else stays a quiet grey</span>
        </div>
        <div className="flex flex-col gap-2">
          <span className="font-medium">Contrast</span>
          <FilterTabs label="Contrast" value={look.contrast ? "high" : "normal"} onChange={(v) => setLook({ contrast: v === "high" })}
            options={[["normal", "Normal"], ["high", "High"]]} />
          <span className="text-xs text-muted">High is black and white with strong outlines, for easier reading</span>
        </div>
        <div className="flex flex-col gap-2">
          <span className="font-medium">Density</span>
          <FilterTabs label="Density" value={look.density} onChange={(v) => setLook({ density: v })}
            options={[["comfy", "Comfy"], ["compact", "Compact"]]} />
          <span className="text-xs text-muted">Compact tightens spacing and text so more fits on screen</span>
        </div>
      </div>
    </Group>
  );
}
