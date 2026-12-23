import { useJustDone } from "../../components/Tick.jsx";

export function Check({ done }) {
  const just = useJustDone(done);
  return (
    <span aria-hidden className={`size-7 shrink-0 swatch grid place-items-center transition-colors duration-200 ${done ? `bg-accent text-accent-foreground ${just ? "tick-pop" : ""}` : "border-2 border-border"}`}>
      {done && <svg viewBox="0 0 16 16" className="size-4"><path pathLength="1" className={just ? "tick-draw" : undefined} d="M3.5 8.5l3 3 6-6.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
    </span>
  );
}
