import { ChevronDown } from "@gravity-ui/icons";
import { Button, Dropdown, Label } from "@heroui/react";
import { useData } from "../data.jsx";
import { FilterTabs } from "./FilterTabs.jsx";
import { Dot } from "./Mark.jsx";

// With everyone's money showing, each gets their colour, to tell whose is whose at a glance
export function useOwnerOptions() {
  const { people, owner, ownerColor } = useData();
  return [["joint", "Joint"], ["a", people.a], ["b", people.b]].map(([id, label]) => ({ id, label, color: owner === "all" ? ownerColor(id) : undefined }));
}

export function OwnerChip({ owner }) {
  const { ownerName, ownerColor } = useData();
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted">
      <span aria-hidden className="size-2 swatch" style={{ background: ownerColor(owner) }} />{ownerName(owner)}
    </span>
  );
}

// Everyone / person tabs for a page. Same setting as "Showing" in the top bar, so they stay in step.
export function PersonTabs({ label = "Whose money", compact = false }) {
  const { owner, setOwner, people, ownerColor } = useData();
  if (compact) { // phone top bar: one button that opens a menu, so the page title keeps its room
    const cur = owner === "a" || owner === "b" ? owner : "all";
    const opts = [["all", "Everyone"], ["a", people.a], ["b", people.b]];
    return (
      <Dropdown>
        <Button size="sm" variant="secondary" aria-label={`${label}: ${opts.find((o) => o[0] === cur)[1]}`} className="gap-1.5">
          {cur === "all" ? <span className="flex -space-x-0.5"><Dot color={ownerColor("a")} /><Dot color={ownerColor("b")} /></span> : <Dot color={ownerColor(cur)} />}
          <span className="max-w-24 truncate">{opts.find((o) => o[0] === cur)[1]}</span>
          <ChevronDown className="size-3.5 text-muted" />
        </Button>
        <Dropdown.Popover placement="bottom end">
          <Dropdown.Menu aria-label={label} selectionMode="single" selectedKeys={[cur]} onAction={(k) => setOwner(k)}>
            {opts.map(([k, name]) => (
              <Dropdown.Item key={k} id={k} textValue={name}>
                {k === "all" ? <span className="flex -space-x-0.5"><Dot color={ownerColor("a")} /><Dot color={ownerColor("b")} /></span> : <Dot color={ownerColor(k)} />}
                <Label>{name}</Label>
              </Dropdown.Item>
            ))}
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown>
    );
  }
  const person = (k) => [k, <span key={k} className="inline-flex items-center gap-1.5"><Dot color={ownerColor(k)} />{people[k]}</span>, null, people[k]];
  return <FilterTabs label={label} value={owner === "a" || owner === "b" ? owner : "all"} onChange={setOwner}
    options={[["all", "Everyone", null, "Everyone"], person("a"), person("b")]} />;
}
