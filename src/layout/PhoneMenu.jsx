import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Bars } from "@gravity-ui/icons";
import { Button, Drawer } from "@heroui/react";
import { useData } from "../data.jsx";
import { Nav } from "./Nav.jsx";

export function PhoneMenu() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const { owner } = useData();
  useEffect(() => setOpen(false), [pathname, owner]); // also covers the back button, and shows you the person you picked
  return (
    <>
      <Button isIconOnly variant="ghost" className="-ml-2 shrink-0" aria-label="Menu" onPress={() => setOpen(true)}><Bars className="size-5" /></Button>
      <Drawer.Backdrop isOpen={open} onOpenChange={setOpen}>
        <Drawer.Content placement="left">
          {/* pan-y: HeroUI turns touch scrolling off so you can swipe the drawer shut. This keeps the swipe and lets a finger scroll */}
          <Drawer.Dialog aria-label="Menu" style={{ touchAction: "pan-y" }} className="w-72 overflow-y-auto overscroll-contain [scrollbar-width:none] sidebar-tint px-4 py-0">
            {/* the menu scrolls behind this, not behind the clock */}
            <div aria-hidden className="sticky top-0 z-10 shrink-0 sidebar-tint h-[calc(1rem+var(--top))]" />
            <div className="min-h-full shrink-0 flex flex-col [&>*]:flex-1" onClick={(e) => e.target.closest("a") && setOpen(false)}><Nav expanded /></div>
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </>
  );
}
