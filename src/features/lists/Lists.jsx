import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus } from "@gravity-ui/icons";
import { Button, Card, ProgressBar } from "@heroui/react";
import { money, money0 } from "../../../shared/format.js";
import { useEditor } from "../../components/FormModal.jsx";
import { Dot } from "../../components/Mark.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";
import { LockedCard } from "../../components/privacy.jsx";
import { Empty } from "../../components/Section.jsx";
import { Amount } from "../../components/Stat.jsx";
import { useData } from "../../data.jsx";
import { usePotColor } from "../../hooks/usePotColor.js";
import { ListForm } from "./ListForm.jsx";
import { listTotals } from "./totals.js";

export default function Lists() {
  const { db } = useData();
  const ed = useEditor();
  const navigate = useNavigate();
  const colorOf = usePotColor();
  const [showDone, setShowDone] = useState(false);
  const lists = db.lists.filter((l) => l.archived === showDone);

  return (
    <>
      <PageHeader title="Budget lists"
        description="Plan a one-off spend, like Christmas presents or a holiday, item by item against a budget. Link it to a pot to see when you can afford it.">
        <Button variant="ghost" onPress={() => setShowDone(!showDone)}>{showDone ? "Show current lists" : "Show finished lists"}</Button>
        <Button onPress={() => ed.open()}><Plus className="size-4" />New list</Button>
      </PageHeader>

      {lists.length === 0 ? (
        <Empty title={showDone ? "No finished lists" : "No lists yet"} action={!showDone && <Button variant="secondary" onPress={() => ed.open()}>Create a list</Button>}>
          {!showDone && `For example: "Christmas 2026" with a ${money0(300)} budget, paid from your Christmas pot.`}
        </Empty>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {lists.map((l) => {
            if (l.locked) return <LockedCard key={l.id} item={l} kind="list" />;
            const t = listTotals(db, l);
            const pot = db.pots.find((p) => p.id === l.pot_id);
            return (
              <Link key={l.id} to={`/lists/${l.id}`}
                className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
                <Card className="p-5 gap-4 h-full hover:bg-surface-hover transition-colors">
                  <div className="flex flex-col gap-1 min-w-0">
                    <p className="text-[15px] font-medium truncate">{l.name}</p>
                    <p className="text-xs text-muted flex items-center gap-1.5">
                      {t.items.length} item{t.items.length === 1 ? "" : "s"}
                      {pot && <><span aria-hidden>·</span><Dot color={colorOf(pot)} className="size-1.5" />{pot.name}</>}
                    </p>
                  </div>
                  <div className="flex items-end justify-between gap-3">
                    <p className={`figure ${t.left < 0 ? "text-danger" : ""}`}><Amount>{money(Math.abs(t.left))}</Amount></p>
                    <p className="text-xs text-muted">{t.left < 0 ? "over" : "left"} of {money(l.budget)}</p>
                  </div>
                  {l.budget > 0 && (
                    <ProgressBar aria-label="Budget used" size="sm" value={Math.min(100, (t.total / l.budget) * 100)} color={t.left < 0 ? "danger" : "accent"}>
                      <ProgressBar.Track><ProgressBar.Fill /></ProgressBar.Track>
                    </ProgressBar>
                  )}
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      {ed.isOpen && <ListForm editing={ed.editing} onClose={ed.close} onSaved={(row) => navigate(`/lists/${row.id}`)} />}
    </>
  );
}
