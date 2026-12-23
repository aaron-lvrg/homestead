// The logo: the two of you, in your own colours, under one roof. The roof takes the text colour.
export const ROOF = "M7 24 L24 9 L41 24";
export function Mark({ a = "#5b7fa6", b = "#c8553d", className = "" }) {
  return (
    <svg viewBox="4 6 40 34" className={className} aria-hidden>
      <path d={ROOF} fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="10.5" y="27" width="12" height="12" rx="3.4" fill={a} />
      <rect x="25.5" y="27" width="12" height="12" rx="3.4" fill={b} />
    </svg>
  );
}

// A small square saying how something is doing. The words beside it say the same, so nobody has to rely on the colour.
const STATUS = { good: "bg-success", check: "bg-warning", bad: "bg-danger", unknown: "bg-muted" };
export const StatusMark = ({ status }) => <span aria-hidden className={`inline-block size-2 shrink-0 swatch ${STATUS[status]}`} />;

export function Dot({ color, className = "size-2" }) {
  return <span aria-hidden className={`${className} swatch shrink-0 inline-block`} style={{ background: color }} />;
}
