import { useEffect, useRef, useState } from "react";
import { CircleInfo } from "@gravity-ui/icons";
import { Popover } from "@heroui/react";

// Explanations sit behind a small ⓘ beside a heading: hover on a computer, tap on a phone.
// (A plain tooltip can't be opened by touch, so this is a popover that also opens on mouse hover.)
export function InfoTip({ children, label = "What's this?" }) {
  const [open, setOpen] = useState(false);
  const timer = useRef(null);
  // mouse only: open on hover, close a moment after leaving (so moving onto the bubble doesn't close it)
  const enter = (e) => { if (e.pointerType !== "mouse") return; clearTimeout(timer.current); setOpen(true); };
  const leave = (e) => { if (e.pointerType !== "mouse") return; clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(false), 150); };
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <Popover isOpen={open} onOpenChange={setOpen}>
      <Popover.Trigger aria-label={label} onPointerEnter={enter} onPointerLeave={leave}
        className="inline-grid place-items-center size-5 -my-1 rounded-full text-muted hover:text-foreground align-middle cursor-help">
        <CircleInfo className="size-3.5" />
      </Popover.Trigger>
      {/* non-modal: no invisible page cover, which made the hover flicker (cover → "left the icon" → close → reopen) */}
      <Popover.Content placement="top" isNonModal className="max-w-72" onPointerEnter={enter} onPointerLeave={leave}>
        <Popover.Dialog className="text-sm leading-snug font-normal">{children}</Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}
