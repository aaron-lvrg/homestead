import { potColor } from "../../shared/colors.js";
import { useData } from "../data.jsx";

export function usePotName() {
  const { db } = useData();
  return (id) => { const p = db.pots.find((x) => x.id === id); return !p || p.locked ? "a private pot" : p.name || "Untitled pot"; };
}

// A pot's colour, falling back to one picked from its position so unpicked pots still differ.
export function usePotColor() {
  const { db } = useData();
  return (pot) => potColor(pot, db.pots.findIndex((p) => p.id === pot?.id));
}
