import { ArrowUpRightFromSquare, Plus } from "@gravity-ui/icons";
import { Button, Card } from "@heroui/react";
import { useEditor } from "../../components/FormModal.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";
import { Empty } from "../../components/Section.jsx";
import { useData } from "../../data.jsx";
import { firstUrl, kindOf, KINDS, mealEmoji, MealForm } from "./parts.jsx";

export function MealLibrary() {
  const { db } = useData();
  const ed = useEditor();
  const meals = db.meals.filter((m) => !m.always).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <PageHeader title="Your meals" description="The meals the Food shop picks from. Tap one to change its ingredients or recipe.">
        <Button onPress={() => ed.open()}><Plus className="size-4" />Add meal</Button>
      </PageHeader>
      {!meals.length ? (
        <Empty title="No meals yet" action={<Button variant="secondary" onPress={() => ed.open()}><Plus className="size-4" />Add your first meal</Button>}>
          Add the meals you cook most weeks with their ingredients.
        </Empty>
      ) : (
        <div className="flex flex-col gap-8">
        {KINDS.map(([kind, title]) => [title, meals.filter((m) => kindOf(m) === kind)]).filter(([, xs]) => xs.length).map(([title, xs]) => (
        <section key={title} className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">{title} <span className="text-muted font-normal text-sm">· {xs.length}</span></h2>
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {xs.map((m) => {
            const lines = m.ingredients.split("\n").map((l) => l.trim()).filter(Boolean);
            const url = firstUrl(m.notes);
            const note = m.notes?.replace(url, "").trim();
            return (
              <Card key={m.id} className="p-5 gap-3 cursor-pointer transition-transform hover:-translate-y-0.5" role="button" tabIndex={0}
                onClick={() => ed.open(m)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), ed.open(m))}>
                <div className="flex items-center gap-3">
                  <span aria-hidden className="size-11 shrink-0 rounded-2xl grid place-items-center text-2xl bg-default">{mealEmoji(m)}</span>
                  <span className="flex-1 min-w-0 font-medium flex items-center gap-1.5">
                    {m.name}
                    {url && <a href={url} target="_blank" rel="noreferrer" aria-label={`${m.name} recipe`} onClick={(e) => e.stopPropagation()}
                      className="text-muted hover:text-accent"><ArrowUpRightFromSquare className="size-3.5" /></a>}
                  </span>
                  <span className="text-xs text-muted tabular-nums shrink-0">{lines.length} items</span>
                </div>
                <p className="text-sm text-muted line-clamp-2">{lines.join(", ") || "No ingredients yet"}</p>
                {note && <p className="text-xs text-muted truncate">{note}</p>}
              </Card>
            );
          })}
        </div>
        </section>
        ))}
        </div>
      )}
      {ed.isOpen && <MealForm editing={ed.editing} onClose={ed.close} />}
    </>
  );
}
