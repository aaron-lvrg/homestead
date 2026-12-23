import { useId } from "react";
import { StatusMark } from "./Mark.jsx";

// One line of settings: what it is on the left, its button on the right. Lines up with Toggle. `children` open underneath.
export function SettingRow({ label, hint, status, action, children }) {
  return (
    <div className="py-3 border-b border-separator first:pt-0 last:border-0 last:pb-0">
      <div className="flex items-center gap-4">
        <div className="flex-1 min-w-0">
          <span className="flex items-center gap-2 text-[15px]">{status && <StatusMark status={status} />}<span className="min-w-0 break-words">{label}</span></span>
          {hint && <span className="block text-xs text-muted mt-0.5 break-words">{hint}</span>}
        </div>
        {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
      </div>
      {children}
    </div>
  );
}

export function Toggle({ label, hint, checked, onChange, end }) {
  const id = useId();
  return (
    <div className="flex items-center gap-4 py-3 border-b border-separator first:pt-0 last:border-0 last:pb-0">
      <label htmlFor={id} className="flex-1 min-w-0 cursor-pointer">
        <span className="block text-[15px]">{label}</span>
        {hint && <span className="block text-xs text-muted mt-0.5">{hint}</span>}
      </label>
      {end}
      <input id={id} type="checkbox" role="switch" className="toggle" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </div>
  );
}
