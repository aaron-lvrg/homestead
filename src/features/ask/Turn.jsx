import { Link } from "react-router-dom";
import { Button } from "@heroui/react";
import { inline } from "../../../shared/changelog.js";
import { dateLabel, isoDate } from "../../../shared/dates.js";
import { currencySymbol } from "../../../shared/format.js";
import { Mark } from "../../components/Mark.jsx";
import { useData } from "../../data.jsx";
import { retry } from "./conversation.js";
import { hideFigures } from "./figures.js";

const Line = ({ text }) => inline(text).map(([kind, t], i) => (kind === "bold" ? <b key={i} className="font-medium">{t}</b> : kind === "code" ? <code key={i}>{t}</code> : t));
// Paragraphs and lists. Headings and links come out as plain text: a model shouldn't be able to put a link in front of you.
function Answer({ text }) {
  const blocks = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim(), item = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)/);
    if (item) { if (blocks.at(-1)?.items) blocks.at(-1).items.push(item[1]); else blocks.push({ items: [item[1]] }); }
    else if (line) blocks.push({ text: line.replace(/^#+\s*/, "") });
  }
  return blocks.map((b, i) => (b.items
    ? <ul key={i} className="flex flex-col gap-1 pl-4 list-[square] marker:text-accent">{b.items.map((t, j) => <li key={j} className="pl-1"><Line text={t} /></li>)}</ul>
    : <p key={i}><Line text={b.text} /></p>));
}

function Speaker({ name }) {
  const { ownerColor } = useData();
  return <p className="flex items-center gap-1.5 text-xs font-medium text-muted"><Mark a={ownerColor("a")} b={ownerColor("b")} className="w-4 shrink-0" />{name}</p>;
}

export function Turn({ turn, day, hide, name }) {
  const shown = (t) => (hide ? hideFigures(t, currencySymbol()) : t);
  return (
    <li className="flex flex-col gap-3">
      {day && <p className="text-xs text-muted text-center">{day === isoDate() ? "Today" : dateLabel(day)}</p>}
      <p className="self-end max-w-[85%] rounded-3xl bg-default px-4 py-2.5 whitespace-pre-wrap break-words">{shown(turn.question)}</p>
      <div className="flex flex-col gap-2 break-words" aria-busy={turn.busy}>
        <Speaker name={name} />
        {turn.answer && <Answer text={shown(turn.answer)} />}
        {turn.busy && !turn.answer && <p className="text-muted">{turn.lookups.length ? `${name} is looking it up…` : `${name} is thinking…`}</p>}
        {turn.error && <p role="alert" className={turn.stopped ? "text-muted" : "text-danger"}>{turn.error}</p>}
        {turn.error && !turn.busy && <div><Button size="sm" variant="secondary" onPress={() => retry(turn)}>Try again</Button></div>}
        {!turn.busy && !turn.error && (turn.lookups.length > 0
          ? <p className="text-xs text-muted">Looked at {turn.lookups.map((l, i) => (
              <span key={l.label}>{i > 0 && " · "}{l.to ? <Link to={l.to} className="underline underline-offset-2 hover:text-foreground">{l.label}</Link> : l.label}</span>))}</p>
          : <p className="text-xs text-muted">Didn't look anything up for this one</p>)}
        {!turn.busy && turn.note && <p className="text-xs text-warning">{turn.note}</p>}
      </div>
    </li>
  );
}
