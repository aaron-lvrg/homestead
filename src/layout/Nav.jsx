import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { ArrowRotateLeft, ChevronDown, LayoutSideContentLeft, Moon, Sun } from "@gravity-ui/icons";
import { Button } from "@heroui/react";
import { confirmDelete } from "../components/ConfirmHost.jsx";
import { Mark, StatusMark } from "../components/Mark.jsx";
import { PersonTabs } from "../components/people.jsx";
import { Reveal } from "../components/Reveal.jsx";
import { useData } from "../data.jsx";
import { DEMO, resetDemo } from "../demo/demo.js";
import { useSystem, versionStatus } from "../features/settings/system.jsx";
import { setLook, useLook } from "../hooks/useLook.js";
import { GROUPS, NAV } from "./menu.js";

export function Nav({ collapsed = false, onToggle, expanded = false }) {
  const { people, ownerColor } = useData();
  const { dark } = useLook();
  const { system } = useSystem();
  const { pathname } = useLocation();
  const [opened, setOpened] = useState({}); // sub-pages opened or closed with the arrow, until you go to another page
  useEffect(() => setOpened({}), [pathname]);
  const navItem = ({ to, label, icon: Icon, child }) => (
    <NavLink key={to} to={to} end={to === "/" || NAV.some((n) => n.to.startsWith(`${to}/`))} title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
      className={({ isActive }) => `group ${row} ${
        collapsed ? `justify-center ${child ? "size-8 pointer-coarse:size-9" : "size-9 pointer-coarse:size-10"}`
          : child ? "gap-2.5 px-2.5 h-8 pointer-coarse:h-9 relative" : "gap-2.5 px-2 h-9 pointer-coarse:h-11"} ${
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

  const askReset = async () => {
    if (await confirmDelete("Reset the demo?", "Everything you've changed goes, and the sample data starts again.", "Reset")) resetDemo();
  };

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
              const inside = kids.some((c) => c.to === pathname);
              const open = kids.length > 0 && (collapsed ? inside || pathname === n.to : opened[n.to] ?? (inside || (!expanded && pathname === n.to)));
              return (
                <div key={n.to} className="flex flex-col gap-0.5">
                  {!collapsed && kids.length > 0 ? (
                    <div className="flex items-center gap-1 [&>a]:flex-1 [&>a]:min-w-0">
                      {navItem(n)}
                      <Button isIconOnly variant="ghost" className={`shrink-0 text-muted ${expanded ? "size-11" : "size-9! pointer-coarse:size-11!"}`} aria-expanded={open} aria-label={`Pages under ${n.label}`}
                        onPress={() => setOpened({ ...opened, [n.to]: !open })}>
                        <ChevronDown className={`size-4 transition-transform duration-250 motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
                      </Button>
                    </div>
                  ) : navItem(n)}
                  {kids.length > 0 && <Reveal open={open} className="-mt-0.5"><div className={`flex flex-col gap-0.5 mt-0.5 ${collapsed ? "items-center" : "ml-[21px] pl-2.5 border-l border-border"}`}>{kids.map(navItem)}</div></Reveal>}
                </div>
              );
            })}
          </div>
        ))}
      </nav>

      <div className={`mt-auto flex flex-col gap-1 ${expanded ? "sticky bottom-0 sidebar-tint border-t border-separator pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]" : ""}`}>
        {DEMO && (
          <Button variant="secondary" isIconOnly={collapsed} aria-label="Reset demo" className={collapsed ? "self-center mb-1" : "w-full mb-2"} onPress={askReset}>
            <ArrowRotateLeft className="size-4" />{!collapsed && "Reset demo"}
          </Button>
        )}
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
