import { useState } from "react";
import { tickSet } from "../../../shared/routine.js";
import { useData } from "../../data.jsx";
import { CHECKIN_KEY } from "../checkin/status.js";

// Ticking routine items for one person on one day. `busy` stops a double tap creating two ticks.
export function useRoutine(owner, date) {
  const { db, create, drop, setting } = useData();
  const [busy, setBusy] = useState({});
  const items = db.routine_items.filter((i) => i.active).sort((a, b) => a.sort - b.sort);
  const set = tickSet(db.routine_ticks, owner);
  const toggle = async (item) => {
    if (busy[item.id]) return;
    setBusy((b) => ({ ...b, [item.id]: true }));
    const tick = db.routine_ticks.find((t) => t.item_id === item.id && t.owner === owner && t.date === date);
    try { if (tick) await drop("routine_ticks", tick.id); else await create("routine_ticks", { item_id: item.id, owner, date }); }
    finally { setBusy((b) => ({ ...b, [item.id]: false })); }
  };
  return {
    daily: items.filter((i) => i.per === "day"), weekly: items.filter((i) => i.per === "week"),
    set, toggle, checkinLast: setting(CHECKIN_KEY, "") || "",
  };
}
