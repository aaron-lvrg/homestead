import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Comments, Xmark } from "@gravity-ui/icons";
import { Button, Spinner, Toast } from "@heroui/react";
import { ConfirmHost } from "../components/ConfirmHost.jsx";
import { PersonTabs } from "../components/people.jsx";
import { AddUpButton, PickTotal, stopAdding } from "../components/PickTotal.jsx";
import { UnlockHost } from "../components/privacy.jsx";
import { useData } from "../data.jsx";
import { DEMO } from "../demo/demo.js";
import { DemoBar } from "../demo/DemoBar.jsx";
import Activity from "../features/activity/Activity.jsx";
import { AskPanel } from "../features/ask/Ask.jsx";
import { ListDetail } from "../features/lists/ListDetail.jsx";
import { useSystem } from "../features/settings/system.jsx";
import Today from "../features/today/Today.jsx";
import Welcome, { DemoBanner, needsWelcome } from "../features/welcome/Welcome.jsx";
import WhatsNew from "../features/whatsnew/WhatsNew.jsx";
import { useLook } from "../hooks/useLook.js";
import { useRemembered } from "../hooks/useRemembered.js";
import { HideAmounts } from "./HideAmounts.jsx";
import { NAV } from "./menu.js";
import { Nav } from "./Nav.jsx";
import { PhoneMenu } from "./PhoneMenu.jsx";
import { markIcon } from "./tabIcon.js";

const DESKTOP = window.matchMedia("(min-width: 64rem)"); // Tailwind's lg, where the sidebar shows
const useDesktop = () => useSyncExternalStore((f) => { DESKTOP.addEventListener("change", f); return () => DESKTOP.removeEventListener("change", f); }, () => DESKTOP.matches);

const readCollapsed = () => { try { return localStorage.getItem("sidebar-collapsed") === "1"; } catch { return false; } };

export function Shell() {
  const { db, error, clearError, owner } = useData();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const toggle = () => {
    setCollapsed(!collapsed);
    try { localStorage.setItem("sidebar-collapsed", collapsed ? "0" : "1"); } catch { /* private mode */ }
  };
  const { hide } = useLook();
  const { system } = useSystem();
  const wide = useDesktop();
  // remembered, but only starts open where the page has room for it: over the page, it would be in the way
  const [remembered, setAsk] = useRemembered("ask-panel", { open: false });
  const [askTouched, setAskTouched] = useState(false);
  const askOpen = remembered.open && (askTouched || window.matchMedia("(min-width: 96rem)").matches);
  const showAsk = (open) => { setAskTouched(true); setAsk({ open }); };
  const panel = askOpen && !!system?.ask;
  const closeAsk = () => { showAsk(false); document.getElementById("ask-button")?.focus(); };
  const { pathname } = useLocation();
  // Phones: Ask is a page, and its button in the top bar takes you there and back to where you were
  const navigate = useNavigate();
  const cameFrom = useRef("/");
  useEffect(() => { if (pathname !== "/ask") cameFrom.current = pathname; }, [pathname]);
  // <main> starts afresh for a new page, and when amounts are hidden or shown. Only a new page gets the entrance.
  const shown = useRef({ pathname, hide, entrance: "page-in" });
  if (shown.current.pathname !== pathname) shown.current = { pathname, hide, entrance: "page-in" };
  else if (shown.current.hide !== hide) shown.current = { pathname, hide, entrance: "swap-in" };
  // Private items lock again as soon as you leave their section (Lists -> a list's page keeps them open).
  const section = pathname.split("/")[1];
  const { lockAll } = useData();
  useEffect(() => { lockAll(); }, [section]);
  useEffect(() => { stopAdding(); window.scrollTo(0, 0); }, [pathname]); // the add-up total is per page; a new page starts at the top
  const { ownerColor } = useData();
  const [colA, colB] = [ownerColor("a"), ownerColor("b")];
  useEffect(() => { const link = document.querySelector('link[rel="icon"]'); if (link) link.href = markIcon(colA, colB); }, [colA, colB]);
  const here = NAV.find((n) => n.to === pathname) ?? NAV.filter((n) => n.to !== "/" && pathname.startsWith(n.to)).at(-1);
  const current = here?.label ?? ({ "/activity": "Activity", "/whats-new": "What's new" }[pathname] ?? "Homestead");
  const { setting } = useData();
  if (db && needsWelcome(db, setting)) return <Welcome />;

  return (
    <div style={panel && wide ? { "--panel": "380px" } : undefined} className={`min-h-dvh bg-background text-foreground max-lg:flex max-lg:flex-col lg:grid transition-[grid-template-columns] duration-250 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${
      collapsed ? "lg:grid-cols-[68px_1fr]" : "lg:grid-cols-[260px_1fr]"}`}>
      <aside className="hidden lg:block sticky top-0 z-30 h-dvh border-r border-separator sidebar-tint">
        {/* the menu is laid out at its final width straight away, so nothing wraps or shifts while the sidebar slides */}
        <div className={`h-full overflow-y-auto overflow-x-hidden [scrollbar-width:none] ${collapsed ? "p-2 py-4" : "p-4"}`}>
          <div className={`h-full ${collapsed ? "w-[51px]" : "w-[227px]"}`}><Nav collapsed={collapsed} onToggle={toggle} /></div>
        </div>
      </aside>

      {/* solid, and right up to the edge: iPhones blur what is under a see-through bar, title and buttons included. See --top in index.css */}
      <header className="lg:hidden sticky top-0 z-20 flex items-center gap-2 bg-background px-3 pt-(--top) min-h-14">
        <PhoneMenu />
        <span className="font-medium truncate">{current}</span>
        <div className="ml-auto flex items-center gap-1"><AddUpButton /><HideAmounts />
          {system?.ask && (pathname === "/ask"
            ? <Button isIconOnly size="sm" variant="ghost" className="text-muted" aria-label="Close Ask" onPress={() => navigate(cameFrom.current)}><Xmark className="size-4" /></Button>
            : <Button isIconOnly size="sm" variant="ghost" className="text-muted" aria-label="Ask" onPress={() => navigate("/ask")}><Comments className="size-4" /></Button>)}
          {/* the switcher lives in the menu; it only shows here as a reminder when you've picked one person */}
          {(owner === "a" || owner === "b") && <PersonTabs label="Whose things to show" compact />}</div>
      </header>
      <ConfirmHost />
      <UnlockHost />
      <Toast.Provider placement="bottom" />
      <div className={`min-w-0 flex-1 flex flex-col transition-[padding] duration-250 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${panel ? "2xl:pr-[380px]" : ""}`}>
      <div className="hidden lg:block sticky top-0 z-20 top-wash backdrop-blur border-b border-separator">
        <div className="max-w-[1536px] w-full mx-auto px-10 h-14 flex items-center justify-between gap-4">
          <span className="text-sm text-muted">{current}</span>
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-3 text-xs text-muted"><span aria-hidden className="max-xl:hidden">Showing</span><PersonTabs label="Whose things to show" /></span>
            <div className="flex items-center gap-1">
              <AddUpButton named />
              <HideAmounts named />
              {system?.ask && <Button id="ask-button" size="sm" variant={panel ? "secondary" : "ghost"} aria-expanded={panel} aria-controls="ask-panel" onPress={() => showAsk(!panel)}><Comments className="size-4" />Ask</Button>}
            </div>
          </div>
        </div>
      </div>
      <main key={`${pathname} ${hide}`} className={`${shown.current.entrance} ${pathname === "/" ? "" : "flat"} min-w-0 px-3 sm:px-4 pt-5 sm:pt-8 pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-10 sm:px-8 lg:px-10 lg:py-10 max-w-[1536px] w-full mx-auto`}>
        {error && (
          <div role="alert" className="mb-4 flex items-center justify-between gap-2 rounded-md bg-danger-soft text-danger-soft-foreground px-4 py-3 text-sm">
            {error}
            <Button isIconOnly size="sm" variant="ghost" aria-label="Dismiss" onPress={clearError}><Xmark className="size-4" /></Button>
          </div>
        )}
        {DEMO ? <DemoBar /> : db && setting("demo") && <DemoBanner />}
        {!db ? (
          <div className="flex justify-center py-24">{!error && <Spinner />}</div>
        ) : (
          <Routes>
            {NAV.map(({ to, el: El }) => <Route key={to} path={to} element={<El {...(to === "/ask" && { wide, openPanel: () => showAsk(true) })} />} />)}
            <Route path="/lists/:id" element={<ListDetail />} />
            <Route path="/activity" element={<Activity />} />
            <Route path="/whats-new" element={<WhatsNew />} />
            <Route path="/money" element={<Navigate to="/" replace />} />
            <Route path="/accounts/allowances" element={<Navigate to="/accounts?allowances=1" replace />} />
            <Route path="/review" element={<Navigate to="/insights?view=year" replace />} />
            <Route path="/month" element={<Navigate to="/" replace />} />
            <Route path="*" element={<Today />} />
          </Routes>
        )}
      </main>
      <PickTotal />
      </div>
      {system?.ask && wide && <AskPanel open={panel} onClose={closeAsk} />}
    </div>
  );
}
