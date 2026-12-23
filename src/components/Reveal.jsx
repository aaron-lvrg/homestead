// Something that opens underneath a row: slides open and shut. Closed content can't be seen, clicked or tabbed to.
export function Reveal({ open, className = "", children }) {
  return <div className={`reveal ${className}`} data-open={!!open}><div>{children}</div></div>;
}
