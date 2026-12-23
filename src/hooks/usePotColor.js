import { potColor } from "../../shared/colors.js";
import { useData } from "../data.jsx";

// A pot's colour, falling back to one picked from its position so unpicked pots still differ.
export function usePotColor() {
  const { db } = useData();
  return (pot) => potColor(pot, db.pots.findIndex((p) => p.id === pot?.id));
}
