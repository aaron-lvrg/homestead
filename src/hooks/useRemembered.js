import { useState } from "react";

// State remembered per table on this device (sort order, filter). Falls back silently if storage is blocked.
export function useRemembered(key, initial) {
  const [value, setValue] = useState(() => {
    try { const v = localStorage.getItem(`table:${key}`); return v ? { ...initial, ...JSON.parse(v) } : initial; } catch { return initial; }
  });
  const set = (v) => { setValue(v); try { localStorage.setItem(`table:${key}`, JSON.stringify(v)); } catch { /* ignore */ } };
  return [value, set];
}
