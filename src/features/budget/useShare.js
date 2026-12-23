import { shareWeight } from "../../../shared/split.js";
import { useData } from "../../data.jsx";

export function useShare() {
  const { db, setting, owner } = useData();
  return shareWeight(db, setting, owner);
}
