import { Card } from "@heroui/react";
import { InfoTip } from "./InfoTip.jsx";
import { Tick } from "./Tick.jsx";

export function Section({ title, description, meta, action, children, className = "" }) {
  return (
    <Card className={`section p-4 sm:p-6 gap-4 ${className}`}>
      {(title || action) && (
        <Card.Header className="flex-row items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <Card.Title className="section-title text-[15px] font-medium flex items-center gap-0.5">
              {title}{description && <InfoTip label={`About ${typeof title === "string" ? title : "this"}`}>{description}</InfoTip>}
            </Card.Title>
            {meta && <Card.Description className="text-sm text-muted">{meta}</Card.Description>}
          </div>
          {action}
        </Card.Header>
      )}
      <Card.Content className="gap-4 flex-1">{children}</Card.Content>
    </Card>
  );
}

export function Empty({ title, children, action }) {
  return (
    <div className="border border-dashed border-border rounded-3xl px-6 py-12 text-center flex flex-col items-center gap-2">
      <p className="font-medium">{title}</p>
      {children && <p className="text-sm text-muted max-w-md">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

// Everything here is done. For use inside a card, so it has no border; it sits in the middle of whatever room there is.
export function CaughtUp({ title, children, action }) {
  return (
    <div className="flex-1 py-4 xl:py-10 text-center flex flex-col items-center justify-center gap-1">
      <Tick done className="size-7 mb-1" />
      <p className="font-medium">{title}</p>
      {children && <p className="text-sm text-muted max-w-xs text-balance">{children}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Meta({ children }) {
  const items = [children].flat().filter(Boolean);
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
      {/* the dots are drawn in index.css, so an item hidden at this width takes its dot with it */}
      {items.map((c, i) => <span key={i} className="meta-item">{c}</span>)}
    </span>
  );
}
