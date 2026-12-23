import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Button, Drawer, Spinner, Toast } from "@heroui/react";
import { Bars, Calendar, Comments, ChartColumn, LayoutSideContentLeft, CircleCheck, ChartLine, Flag, Gear, House, Moon, Receipt, Sun, Wallet, Xmark, Lock, ShoppingBasket, BookOpen, Flame, SquareListUl, CreditCard, Eye, EyeSlash, LayoutColumns3 } from "@gravity-ui/icons";
import { DataProvider, useData } from "./data.jsx";
import AuthGate from "./Login.jsx";
import { useSystem, versionStatus } from "./system.jsx";
import Welcome, { DemoBanner, needsWelcome } from "./Welcome.jsx";
import { ConfirmHost, Dot, Mark, ROOF, PersonTabs, PickTotal, Reveal, StatusMark, clearPicks, useRemembered, UnlockHost, setLook, useLook } from "./ui.jsx";
import Budget from "./pages/Budget.jsx";
import Checkin from "./pages/Checkin.jsx";
import Bills from "./pages/Bills.jsx";
import Pots from "./pages/Pots.jsx";
import Accounts from "./pages/Accounts.jsx";
import Debts from "./pages/Debts.jsx";
import Lists, { ListDetail } from "./pages/Lists.jsx";
import Meals, { MealLibrary } from "./pages/Meals.jsx";
import Planner from "./pages/Planner.jsx";
import Todos from "./pages/Todos.jsx";
import Settings from "./pages/Settings.jsx";
import Review from "./pages/Review.jsx";
import Today from "./pages/Today.jsx";
import Routine from "./pages/Routine.jsx";
import Activity from "./pages/Activity.jsx";
import WhatsNew from "./pages/WhatsNew.jsx";
import Ask, { AskPanel } from "./pages/Ask.jsx";

// Sidebar, and the same menu sliding in on phones. Sub-pages (child) show under the page above them: on desktop only while you're in that section.
const NAV = [
  { to: "/", label: "Today", icon: House, el: Today, group: "" }, // on its own above the groups
  { to: "/ask", label: "Ask", icon: Comments, el: Ask, group: "", unlisted: true }, // not in the menu: its button is in the top bar once a model is set up
  { to: "/todos", label: "To-dos", icon: LayoutColumns3, el: Todos, group: "Home" },
  { to: "/routine", label: "Routine", icon: Flame, el: Routine, group: "Home" },
  { to: "/meals", label: "Food shop", icon: ShoppingBasket, el: Meals, group: "Home" },
  { to: "/meals/saved", label: "Your meals", icon: BookOpen, el: MealLibrary, child: true },
  { to: "/budget", label: "Monthly budget", icon: Calendar, el: Budget, group: "Money" },
  { to: "/checkin", label: "Weekly check-in", icon: CircleCheck, el: Checkin, child: true },
  { to: "/bills", label: "Bills & subscriptions", icon: Receipt, el: Bills, child: true },
  { to: "/lists", label: "Budget lists", icon: SquareListUl, el: Lists, child: true },
  { to: "/review", label: "Year in review", icon: ChartColumn, el: Review, group: "Money" },
  { to: "/accounts", label: "Net worth", icon: ChartLine, el: Accounts, group: "Grow" },
  { to: "/accounts/debts", label: "Debts", icon: CreditCard, el: Debts, child: true },
  { to: "/pots", label: "Savings pots", icon: Wallet, el: Pots, group: "Grow" },
  { to: "/planner", label: "Life planner", icon: Flag, el: Planner, group: "Grow" },
  { to: "/settings", label: "Settings", icon: Gear, el: Settings },
];
// each child's parent is the nearest top-level item above it, and it shares that item's group
NAV.forEach((n, i) => { if (n.child) { const p = NAV.slice(0, i).findLast((x) => !x.child); n.parent = p.to; n.group = p.group; } });
const GROUPS = ["", "Home", "Money", "Grow"];

// The tab icon: the logo in your own colours (public/icon.svg has the defaults). The roof follows the browser's light or dark theme.
const markIcon = (a, b) => "data:image/svg+xml," + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="4 3 40 40"><style>path{stroke:#1b1d23}@media(prefers-color-scheme:dark){path{stroke:#f1f2f5}}</style>` +
  `<path d="${ROOF}" fill="none" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><rect x="10.5" y="27" width="12" height="12" rx="3.4" fill="${a}"/><rect x="25.5" y="27" width="12" height="12" rx="3.4" fill="${b}"/></svg>`);

const DESKTOP = window.matchMedia("(min-width: 64rem)"); // Tailwind's lg, where the sidebar shows
const useDesktop = () => useSyncExternalStore((f) => { DESKTOP.addEventListener("change", f); return () => DESKTOP.removeEventListener("change", f); }, () => DESKTOP.matches);

const readCollapsed = () => { try { return localStorage.getItem("sidebar-collapsed") === "1"; } catch { return false; } };

function Nav({ collapsed = false, onToggle, expanded = false }) {
  const { people, ownerColor } = useData();
  const { dark } = useLook();
  const { system } = useSystem();
  const { pathname } = useLocation();
  // Quiet menu: grey icons, the accent only on the icon of the page you're on
  const navItem = ({ to, label, icon: Icon, child }) => (
    <NavLink key={to} to={to} end={to === "/" || NAV.some((n) => n.to.startsWith(`${to}/`))} title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
      className={({ isActive }) => `group ${row} ${
        collapsed ? `justify-center ${child ? "size-8 pointer-coarse:size-9" : "size-9 pointer-coarse:size-10"}`
          : child ? "gap-2.5 px-2.5 h-8 pointer-coarse:h-9 relative" : "gap-2.5 px-2 h-9 pointer-coarse:h-11"} ${
        // the page you're on: a soft grey, plus a bit of accent on the line for a sub-page
        isActive ? `active bg-[color-mix(in_oklab,var(--foreground)_8%,transparent)] text-foreground font-medium ${
          child && !collapsed ? "before:absolute before:-left-[11px] before:inset-y-1.5 before:w-0.5 before:rounded-full before:bg-accent" : ""}`
          : "text-muted hover:text-foreground hover:bg-[color-mix(in_oklab,var(--foreground)_5%,transparent)]"}}`}>
      {child ? <Icon className="shrink-0 size-3.5 group-[.active]:text-accent-ink" aria-hidden />
        : <span aria-hidden className="size-7 shrink-0 grid place-items-center group-[.active]:text-accent-ink"><Icon className="size-4" /></span>}
      {!collapsed && <span className="menu-label truncate">{label}</span>}
    </NavLink>
  );
  const versionLink = "press rounded-2xl hover:bg-default hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-focus";
  const row = "press flex items-center rounded-2xl text-sm transition-colors focus-visible:outline-2 focus-visible:outline-focus";

  return (
    <div className="flex flex-col gap-6 h-full">
      <div className={`flex items-start gap-2 ${collapsed ? "justify-center" : `pl-2 ${onToggle ? "pr-7" : ""}`}`}>
          <div className="flex items-center gap-2.5 pt-1 min-w-0">
            <Mark a={ownerColor("a")} b={ownerColor("b")} className="w-6 shrink-0" />
            {!collapsed && (
            <div className="flex flex-col gap-1 min-w-0">
              <p className="font-display text-lg font-medium leading-none tracking-tight">Homestead</p>
              <p className="text-xs text-muted truncate">{people.a} & {people.b}</p>
            </div>
            )}
          </div>
        {/* placed against the aside: inside it when open, gliding out to float on its edge when closed */}
        {onToggle && (
          <Button isIconOnly size="sm" variant="ghost" className={`absolute top-3 border text-muted hover:text-foreground transition-[right,background-color,border-color] duration-250 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${
            collapsed ? "-right-4 bg-surface border-border" : "right-3 border-transparent"}`} onPress={onToggle}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed}>
            <LayoutSideContentLeft className="size-4" />
          </Button>
        )}
      </div>

      {expanded && (
        <div className="menu-people flex flex-col gap-2">
          <p className="px-2 text-xs text-muted">Showing</p>
          <PersonTabs label="Whose things to show" />
        </div>
      )}

      <nav className={`flex flex-col gap-4 ${collapsed ? "items-center" : ""}`} aria-label="Main">
        {GROUPS.map((g) => (
          <div key={g} className={`flex flex-col gap-0.5 ${collapsed ? "items-center pt-3 border-t border-separator first:border-0 first:pt-0" : ""}`}>
            {!collapsed && g && <p className="px-2 pb-1 text-xs text-muted">{g}</p>}
            {NAV.filter((n) => n.group === g && !n.child && !n.unlisted).map((n) => {
              const kids = NAV.filter((c) => c.parent === n.to);
              const open = kids.length > 0 && (expanded || pathname === n.to || kids.some((c) => c.to === pathname));
              return (
                <div key={n.to} className="flex flex-col gap-0.5">
                  {navItem(n)}
                  {kids.length > 0 && <Reveal open={open} className="-mt-0.5"><div className={`flex flex-col gap-0.5 mt-0.5 ${collapsed ? "items-center" : "ml-[21px] pl-2.5 border-l border-border"}`}>{kids.map(navItem)}</div></Reveal>}
                </div>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Settings with the light/dark switch beside it (stacked when the sidebar is collapsed), then the version. Pinned to the bottom on phones */}
      <div className={`mt-auto flex flex-col gap-1 ${expanded ? "sticky bottom-0 sidebar-tint border-t border-separator pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]" : ""}`}>
        <div className={`flex gap-1 ${collapsed ? "flex-col items-center" : "items-center [&>a]:flex-1"}`}>
          {navItem(NAV.find((n) => n.to === "/settings"))}
          <Button variant="ghost" size="sm" isIconOnly className="text-muted shrink-0" aria-label={dark ? "Light mode" : "Dark mode"}
            onPress={() => setLook({ mode: dark ? "light" : "dark" })}>
            {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>
        </div>
        {!collapsed && system && (
          <div className="flex text-xs text-muted [&>a]:flex-1 [&>a]:h-8 [&>a]:flex [&>a]:items-center [&>a]:justify-center [&>a]:gap-1.5">
            <Link to="/whats-new" title={versionStatus(system) === "good" ? "Up to date. See what's new" : "What's new"} className={versionLink}><StatusMark status={versionStatus(system)} />v{system.version}</Link>
            {system.update.available && <Link to="/settings?tab=data" className={`${versionLink} text-accent-ink`}>{system.update.latest.version} is out</Link>}
          </div>
        )}
      </div>
    </div>
  );
}

// Swaps every amount for dots, for when someone's looking over your shoulder. Kept per device.
function HideAmounts({ named }) {
  const { hide } = useLook();
  const Icon = hide ? EyeSlash : Eye;
  return (
    <Button isIconOnly={!named} size="sm" variant="ghost" className={named ? "" : "text-muted"} aria-label={hide ? "Show amounts" : "Hide amounts"} onPress={() => setLook({ hide: !hide })}>
      <Icon className="size-4" />{named && (hide ? "Show" : "Hide")}
    </Button>
  );
}

// Phones: the sidebar, behind a button in the top bar. Picking a page closes it.
function PhoneMenu() {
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
          <Drawer.Dialog aria-label="Menu" style={{ touchAction: "pan-y" }} className="w-72 overflow-y-auto overscroll-contain [scrollbar-width:none] sidebar-tint px-4 pb-0 pt-[calc(1rem+env(safe-area-inset-top))]">
            {/* tapping the page you're already on closes it too */}
            <div className="min-h-full shrink-0 flex flex-col [&>*]:flex-1" onClick={(e) => e.target.closest("a") && setOpen(false)}><Nav expanded /></div>
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </>
  );
}

function Shell() {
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
  useEffect(() => { lockAll(); }, [section]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { clearPicks(); window.scrollTo(0, 0); }, [pathname]); // the add-up total is per page; a new page starts at the top
  const { ownerColor } = useData();
  const [colA, colB] = [ownerColor("a"), ownerColor("b")];
  useEffect(() => { const link = document.querySelector('link[rel="icon"]'); if (link) link.href = markIcon(colA, colB); }, [colA, colB]);
  const here = NAV.find((n) => n.to === pathname) ?? NAV.filter((n) => n.to !== "/" && pathname.startsWith(n.to)).at(-1);
  const current = here?.label ?? ({ "/activity": "Activity", "/whats-new": "What's new" }[pathname] ?? "Homestead");
  const { setting } = useData();
  if (db && needsWelcome(db, setting)) return <Welcome />;

  return (
    <div style={panel && wide ? { "--panel": "380px" } : undefined} className={`min-h-dvh bg-background text-foreground lg:grid transition-[grid-template-columns] duration-250 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${
      collapsed ? "lg:grid-cols-[68px_1fr]" : "lg:grid-cols-[260px_1fr]"}`}>
      {/* Persistent sidebar, attached to the left edge */}
      <aside className="hidden lg:block sticky top-0 z-30 h-dvh border-r border-separator sidebar-tint">
        {/* the menu is laid out at its final width straight away, so nothing wraps or shifts while the sidebar slides */}
        <div className={`h-full overflow-y-auto overflow-x-hidden [scrollbar-width:none] ${collapsed ? "p-2 py-4" : "p-4"}`}>
          <div className={`h-full ${collapsed ? "w-[51px]" : "w-[227px]"}`}><Nav collapsed={collapsed} onToggle={toggle} /></div>
        </div>
      </aside>

      <header className="lg:hidden sticky top-0 z-20 flex items-center gap-2 top-wash backdrop-blur px-3 pt-[env(safe-area-inset-top)] min-h-14">
        <PhoneMenu />
        <span className="font-medium truncate">{current}</span>
        <div className="ml-auto flex items-center gap-1"><HideAmounts />
          {system?.ask && (pathname === "/ask"
            ? <Button isIconOnly size="sm" variant="ghost" className="text-muted" aria-label="Close Ask" onPress={() => navigate(cameFrom.current)}><Xmark className="size-4" /></Button>
            : <Button isIconOnly size="sm" variant="ghost" className="text-muted" aria-label="Ask" onPress={() => navigate("/ask")}><Comments className="size-4" /></Button>)}
          {/* the switcher lives in the menu; it only shows here as a reminder when you've picked one person */}
          {(owner === "a" || owner === "b") && <PersonTabs label="Whose things to show" compact />}</div>
      </header>
      <ConfirmHost />
      <UnlockHost />
      <Toast.Provider placement="bottom" />
      <PickTotal />

      <div className={`min-w-0 flex flex-col transition-[padding] duration-250 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${panel ? "2xl:pr-[380px]" : ""}`}>
      {/* Persistent top bar: whose money every page shows */}
      <div className="hidden lg:block sticky top-0 z-20 top-wash backdrop-blur border-b border-separator">
        <div className="max-w-[1536px] w-full mx-auto px-10 h-14 flex items-center justify-between gap-4">
          <span className="text-sm text-muted">{current}</span>
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-3 text-xs text-muted"><span aria-hidden className="max-xl:hidden">Showing</span><PersonTabs label="Whose things to show" /></span>
            <div className="flex items-center gap-1">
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
        {db && setting("demo") && <DemoBanner />}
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
            <Route path="/month" element={<Navigate to="/" replace />} />
            <Route path="*" element={<Today />} />
          </Routes>
        )}
      </main>
      </div>
      {system?.ask && wide && <AskPanel open={panel} onClose={closeAsk} />}
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthGate><DataProvider><Shell /></DataProvider></AuthGate>
    </BrowserRouter>
  );
}
