import { Card } from "@heroui/react";

// One group of settings: its name and what it's for on the left, the controls on the right. Stacked on phones,
// and a card on the welcome screens, which borrow a few of these.
// `wide` keeps the heading on top at every size, for a table that needs the room.
export function Group({ title, description, wide, children }) {
  return (
    <Card className={`section p-4 sm:p-6 gap-4 ${wide ? "" : "settings-group"}`}>
      <div>
        <h2 className="section-title text-[15px] font-medium">{title}</h2>
        {description && <p className="text-sm text-muted mt-1">{description}</p>}
      </div>
      <div className="flex flex-col gap-4 min-w-0">{children}</div>
    </Card>
  );
}

export const panel = "flex flex-col gap-6 p-0";
