import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, Sliders } from "@gravity-ui/icons";
import { Button, Card, Modal } from "@heroui/react";
import { addDays, dateLabel, isoDate } from "../../../shared/dates.js";
import { region } from "../../../shared/format.js";
import { monthKey } from "../../../shared/paydays.js";
import { DonutChart } from "../../components/charts/DonutChart.jsx";
import { useData } from "../../data.jsx";
import { useMedia } from "../../hooks/useMedia.js";
import { useRemembered } from "../../hooks/useRemembered.js";
import { ActivityCard } from "../activity/Activity.jsx";
import { PaydayCountdown } from "../budget/Payday.jsx";
import { useMonthDonut } from "../insights/Breakdowns.jsx";
import { RoutineCard } from "../routine/RoutineCard.jsx";
import { SystemNotices } from "../settings/system.jsx";
import { AtAGlance, GettingStarted, MonthTodo } from "./Overview.jsx";

const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };

// `beside`: next to To do, where stacking the figures under a bigger chart fills the taller card
function MonthDonut({ bd, data, beside }) {
  return (
    <section className="flex flex-col gap-4 h-full" aria-labelledby="today-month">
      <div className="flex items-baseline justify-between">
        <h2 id="today-month" className="text-lg font-medium">This month</h2>
        <span className="text-sm text-muted">As planned</span>
      </div>
      <Link to="/insights" className="flex-1 flex flex-col">
        <Card className="flex-1 p-4 sm:p-6 hover:bg-default/40 transition-colors">
          <DonutChart data={data} title={bd.income > 0 ? "Income" : "Planned"} half size={beside ? 400 : 260} stacked={beside} />
        </Card>
      </Link>
    </section>
  );
}

// What Today shows, chosen per device (each of you can have your own phone set up differently).
const PARTS = [["glance", "At a glance"], ["routine", "Routine"], ["todo", "To do"], ["activity", "Activity"], ["donut", "This month"]];
function Customise({ shown, setShown, onClose }) {
  const row = "flex items-center justify-between gap-3 py-3 border-b border-separator last:border-0 text-[15px] cursor-pointer";
  return (
    <Modal>
      <Modal.Backdrop isOpen onOpenChange={(o) => !o && onClose()}>
        <Modal.Container>
          <Modal.Dialog className="sm:max-w-sm max-h-[90dvh]">
            <Modal.CloseTrigger />
            <Modal.Header><Modal.Heading>Show on Today</Modal.Heading></Modal.Header>
            <Modal.Body className="flex flex-col pb-2 overflow-y-auto">
              <p className="text-sm text-muted pb-2">Only on this device, so each of you can set up your own</p>
              {PARTS.map(([k, label]) => (
                <label key={k} className={row}>
                  {label}
                  <input type="checkbox" role="switch" className="toggle" checked={shown[k]} onChange={(e) => setShown({ ...shown, [k]: e.target.checked })} />
                </label>
              ))}
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

export default function Today() {
  const [saved, setShown] = useRemembered("today-parts", {});
  const shown = { ...Object.fromEntries(PARTS.map(([k]) => [k, true])), ...saved }; // a part added later starts shown
  const [customising, setCustomising] = useState(false);
  const { owner, people } = useData();
  const today = isoDate();
  const [date, setDate] = useState(today);
  // "Everyone": both of you, with this phone's owner first (set in Settings → Notifications on this phone)
  const me = (() => { try { return localStorage.getItem("this-phone"); } catch { return null; } })();
  const who = owner !== "all" ? [owner] : me === "b" ? ["b", "a"] : ["a", "b"];
  // say hello by name when we know whose screen this is: the person picked at the top, else this phone's owner
  const name = people[owner !== "all" ? owner : me];
  const isToday = date === today;
  const wide = useMedia("(min-width: 80rem)"); // Tailwind's xl
  const month = useMonthDonut(monthKey());
  const showMonth = shown.donut && month.planned > 0;
  return (
    <>
      <div className="flex flex-col items-center text-center sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:text-left gap-4 mb-8 lg:mb-10">
        <div>
          <p className="text-muted text-[15px]">{new Date(date + "T12:00:00").toLocaleDateString(region().locale, { weekday: "long", day: "numeric", month: "long" })}</p>
          <h1 className="text-[32px] leading-[1.15]">{isToday ? greeting() : "Catching up"}{name ? `, ${name}` : ""}</h1>
        </div>
        <div className="flex items-center gap-1">
          <Button isIconOnly variant="ghost" aria-label="Previous day" isDisabled={date <= addDays(today, -6)} onPress={() => setDate(addDays(date, -1))}>
            <ChevronLeft className="size-4" />
          </Button>
          <Button variant="ghost" size="sm" isDisabled={isToday} onPress={() => setDate(today)}>{isToday ? "Today" : dateLabel(date)}</Button>
          <Button isIconOnly variant="ghost" aria-label="Next day" isDisabled={isToday} onPress={() => setDate(addDays(date, 1))}>
            <ChevronRight className="size-4" />
          </Button>
          <Button isIconOnly variant="ghost" aria-label="Choose what shows on Today" onPress={() => setCustomising(true)}>
            <Sliders className="size-4" />
          </Button>
        </div>
      </div>
      <div className="flex flex-col gap-6 lg:gap-10">
        <SystemNotices />
        <GettingStarted />
        {customising && <Customise shown={shown} setShown={setShown} onClose={() => setCustomising(false)} />}
        {shown.glance && <section className="flex flex-col gap-4" aria-labelledby="today-glance">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <h2 id="today-glance" className="text-lg font-medium">At a glance</h2>
            <div className="[&>p]:mt-0"><PaydayCountdown /></div>
          </div>
          <AtAGlance who={who} />
        </section>}
        {shown.routine && <section className="@container flex flex-col gap-4 min-w-0" aria-labelledby="today-routine">
          <div className="flex items-baseline justify-between">
            <h2 id="today-routine" className="text-lg font-medium">Routine</h2>
            <Link to="/routine" className="text-sm text-muted hover:text-foreground">Full routine</Link>
          </div>
          {/* two cards side by side only when there's room for both */}
          <div className={`grid gap-6 ${who.length > 1 ? "@2xl:grid-cols-2" : ""}`}>
            {who.map((o) => <RoutineCard key={o} owner={o} date={date} />)}
          </div>
        </section>}
        {/* Wide screens: To do and the month side by side at one height, then Activity across both */}
        <div className={`flex flex-col gap-6 lg:gap-10 ${shown.todo && showMonth ? "xl:grid xl:gap-x-6 xl:grid-cols-2" : ""}`}>
          {shown.todo && <div className="min-w-0"><MonthTodo tabs={showMonth} /></div>}
          {shown.activity && <div className="min-w-0 xl:order-last xl:col-span-full"><ActivityCard /></div>}
          {showMonth && <div className="min-w-0"><MonthDonut {...month} beside={wide && shown.todo} /></div>}
        </div>
      </div>
    </>
  );
}
