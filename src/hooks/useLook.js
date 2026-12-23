import { useEffect, useState } from "react";
import { hideMoney } from "../../shared/format.js";

// How the app looks on this device: light/dark/system, an accent (`base`), high contrast, density, and whether amounts are hidden.
// Applied to <html> as the light/dark class plus data attributes (see index.css). Older installs saved
// only the mode, under HeroUI's "heroui-theme" key, so that's read as the starting mode.
const LOOK_EVENT = "look";
const readLook = () => {
  let saved = {};
  let mode = "system";
  try { saved = JSON.parse(localStorage.getItem("look") || "{}"); mode = localStorage.getItem("heroui-theme") || mode; } catch { /* private mode */ }
  // before v3 there were several styles and an accent: the accent carries over (blue is saved as "navy")
  if (!(saved.v >= 3)) {
    const { accent, style } = saved;
    const base = !accent || accent === "blue" || (accent === "tangerine" && !(saved.v >= 2)) ? "navy" : accent;
    saved = { mode: saved.mode ?? mode, density: saved.density ?? "comfy", base, contrast: style === "contrast" };
  }
  return { mode, base: "navy", contrast: false, density: "comfy", hide: false, ...saved, v: 3 };
};
const prefersDark = () => window.matchMedia?.("(prefers-color-scheme: dark)").matches;
export function applyLook(look = readLook()) {
  const theme = look.mode === "system" ? (prefersDark() ? "dark" : "light") : look.mode;
  const html = document.documentElement;
  html.dataset.switching = ""; // no fading while the colours change, or slow cards stay white on a dark page for a moment
  html.classList.remove("light", "dark");
  html.classList.add(theme);
  Object.assign(html.dataset, { theme, base: look.base, contrast: look.contrast ? "high" : "normal", density: look.density, hide: look.hide ? "on" : "off" });
  hideMoney(look.hide);
  // the phone's status bar matches the page
  const page = getComputedStyle(html).getPropertyValue("--background");
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.content = page; });
  requestAnimationFrame(() => requestAnimationFrame(() => { delete html.dataset.switching; }));
  return theme;
}
export function setLook(patch) {
  const next = { ...readLook(), ...patch };
  try { localStorage.setItem("look", JSON.stringify(next)); } catch { /* private mode */ }
  applyLook(next);
  window.dispatchEvent(new Event(LOOK_EVENT));
}
export function useLook() {
  const [look, set] = useState(readLook);
  useEffect(() => {
    const sync = () => set(readLook());
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    window.addEventListener(LOOK_EVENT, sync);
    media?.addEventListener("change", sync);
    return () => { window.removeEventListener(LOOK_EVENT, sync); media?.removeEventListener("change", sync); };
  }, []);
  return { ...look, dark: look.mode === "dark" || (look.mode === "system" && prefersDark()) };
}
