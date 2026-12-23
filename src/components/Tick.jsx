import { useEffect, useRef } from "react";

// True once something is ticked in front of you, so ticks draw themselves then and not every time a page opens.
export function useJustDone(done) {
  const was = useRef(done);
  useEffect(() => { if (!done) was.current = false; }, [done]);
  return done && !was.current;
}

export function Tick({ done, className = "size-5" }) {
  const just = useJustDone(!!done);
  return (
    <svg viewBox="0 0 20 20" className={`${className} shrink-0`} aria-hidden fill="none">
      <rect x="1.5" y="1.5" width="17" height="17" rx="4.8" className={done ? "fill-transparent" : "stroke-[var(--border)]"} strokeWidth="1.5" />
      {done && (
        <path pathLength="1" className={just ? "tick-draw" : undefined} d="M4.2 10.6c1.1.6 2.3 1.7 3.3 3.2.3.4.8.4 1-.1 1.6-3.5 3.9-6.6 7.4-9.3" stroke="var(--accent)"
          strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}
