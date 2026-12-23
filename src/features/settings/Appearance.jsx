import { FilterTabs } from "../../components/FilterTabs.jsx";
import { setLook, useLook } from "../../hooks/useLook.js";
import { Group } from "./Group.jsx";

// Base colours: [value, name, deep tone, accent], in the order they show. index.css has what each one does
const BASES = [["navy", "Navy", "#142236", "#3aa6e0"], ["teal", "Teal", "#0f2727", "#5fd6cc"], ["green", "Green", "#16281b", "#78d493"], ["violet", "Violet", "#241d36", "#b9a0ff"],
  ["rose", "Rose", "#321a20", "#ff8aa0"], ["tangerine", "Tangerine", "#2b1f18", "#ff9d5c"], ["gold", "Gold", "#28210f", "#f2c75c"], ["graphite", "Graphite", "#212327", "#b8bdc9"]];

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
          <span className="font-medium">Base colour</span>
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-y-3 justify-items-center" role="radiogroup" aria-label="Base colour">
            {BASES.map(([v, name, deep, accent]) => (
              <button key={v} type="button" role="radio" aria-checked={look.base === v} onClick={() => setLook({ base: v })}
                className={`group w-16 flex flex-col items-center gap-1.5 text-xs outline-none ${look.base === v ? "font-medium" : "text-muted hover:text-foreground"}`}>
                <span aria-hidden className={`size-10 swatch ring-offset-2 ring-offset-background group-focus-visible:ring-2 group-focus-visible:ring-focus ${look.base === v ? "ring-2 ring-foreground" : ""}`}
                  style={{ background: `linear-gradient(135deg, ${deep} 50%, ${accent} 50%)` }} />
                {name}
              </button>
            ))}
          </div>
          <span className="text-xs text-muted">Tints the whole app: the background, the cards and the buttons</span>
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
