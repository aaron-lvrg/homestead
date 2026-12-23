// What's new: CHANGELOG.md, built into the app, so it works offline and needs no access to GitHub.
import changelog from "../../../CHANGELOG.md?raw";
import { inline, parseChangelog } from "../../../shared/changelog.js";
import { dateLabel } from "../../../shared/dates.js";
import { PageHeader } from "../../components/PageHeader.jsx";
import { Section } from "../../components/Section.jsx";
import { useSystem } from "../settings/system.jsx";

const releases = parseChangelog(changelog);

const Text = ({ children }) => inline(children).map(([kind, text, href], i) =>
  kind === "bold" ? <b key={i} className="font-medium text-foreground">{text}</b>
    : kind === "code" ? <code key={i} className="rounded-md bg-default px-1.5 py-0.5 text-[0.85em] break-words">{text}</code>
    : kind === "link" ? <a key={i} href={href} target="_blank" rel="noreferrer" className="underline underline-offset-2">{text}</a>
    : text);

export default function WhatsNew() {
  const { system } = useSystem();
  return (
    <>
      <PageHeader title="What's new" meta={system && `You have version ${system.version}`} />
      <div className="flex flex-col gap-6">
        {releases.map((r) => (
          <Section key={r.version ?? "next"} title={r.version ? `Version ${r.version}` : "Latest changes"}
            meta={r.version ? r.date && dateLabel(r.date) : "Not in a numbered version yet"}>
            <div className="max-w-2xl flex flex-col gap-6 text-[15px]">
              {r.intro && <p><Text>{r.intro}</Text></p>}
              {r.groups.map((g) => (
                <div key={g.title} className="flex flex-col gap-2">
                  {g.title && <h3 className="text-sm font-medium">{g.title}</h3>}
                  <ul className="flex flex-col gap-2 pl-4 list-[square] marker:text-accent text-muted">
                    {g.items.map((t) => <li key={t} className="pl-1"><Text>{t}</Text></li>)}
                  </ul>
                </div>
              ))}
            </div>
          </Section>
        ))}
      </div>
    </>
  );
}
