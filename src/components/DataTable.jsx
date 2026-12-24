import { Table } from "@heroui/react";

// Sort rows by sort.column using getters[column](row). Strings compare naturally, numbers numerically.
export function sortRows(rows, sort, getters) {
  const get = getters[sort.column];
  if (!get) return rows;
  const dir = sort.direction === "descending" ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = get(a), y = get(b);
    const cmp = typeof x === "number" && typeof y === "number" ? x - y : String(x ?? "").localeCompare(String(y ?? ""), "en", { numeric: true });
    return cmp * dir;
  });
}

// Clicking the active column flips direction; a new column starts ascending (or descending for money).
function nextSort(sort, column, firstDirection = "ascending") {
  if (sort.column === column) return { column, direction: sort.direction === "ascending" ? "descending" : "ascending" };
  return { column, direction: firstDirection };
}

const SortArrow = ({ down, className = "" }) => (
  <svg viewBox="0 0 12 12" className={`size-3 transition-[transform,opacity] ${down ? "rotate-180" : ""} ${className}`} aria-hidden fill="none">
    <path d="M3 7.5 6 4.5l3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// Sortable header for our own (non-HeroUI) grids. Same look as HeroUI's SortableColumnHeader.
export function SortHeader({ sort, column, onSort, children, align = "left", firstDirection }) {
  const active = sort.column === column;
  return (
    <span role="columnheader" aria-sort={active ? sort.direction : "none"} className={align === "right" ? "text-right" : ""}>
      <button type="button" onClick={() => onSort(nextSort(sort, column, firstDirection))}
        className={`inline-flex items-center gap-1 rounded hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-focus ${
          active ? "text-foreground" : ""} ${align === "right" ? "flex-row-reverse" : ""}`}>
        {children}
        <SortArrow down={active && sort.direction === "descending"} className={active ? "opacity-100" : "opacity-0"} />
      </button>
    </span>
  );
}

// Phones hide most columns, headings and all, so what you can sort by is listed instead. options: [column, label, firstDirection]
export function PhoneSort({ sort, onSort, options }) {
  return (
    <div className="sm:hidden flex flex-wrap items-center gap-x-4 text-xs text-muted border-b border-separator">
      Sort by
      {options.map(([column, label, firstDirection]) => {
        const active = sort.column === column;
        return (
          <button key={column} type="button" onClick={() => onSort(nextSort(sort, column, firstDirection))} aria-pressed={active}
            aria-label={active ? `${label}, ${sort.direction}` : label} className={`h-10 inline-flex items-center gap-1 ${active ? "text-foreground" : ""}`}>
            {label}{active && <SortArrow down={sort.direction === "descending"} />}
          </button>
        );
      })}
    </div>
  );
}

// Read-only sortable table on HeroUI's Table. columns: [{ id, label, sortable, align, hideOnMobile }].
// Rows open with a click or Enter via onRowAction. phoneSort: what phones can sort by, in place of the headings (see PhoneSort).
export function DataTable({ label, columns, rows, sort, onSort, renderCell, onRowAction, rowClassName, phoneSort, empty = "Nothing here" }) {
  const hide = (c) => (c.hideOnMobile ? "hidden sm:table-cell" : "");
  const align = (c) => (c.align === "right" ? "text-right" : "");
  const main = columns.find((c) => !c.hideOnMobile); // on phones this one takes the room that's left and cuts long names short, so amounts always fit
  const fit = (c) => (c === main ? "max-sm:w-full max-sm:max-w-0" : "");
  const table = (
    <Table variant="secondary">
      <Table.ScrollContainer>
        <Table.Content aria-label={label} sortDescriptor={sort} onSortChange={onSort}
          onRowAction={onRowAction ? (key) => onRowAction(rows.find((r) => r.id === key)) : undefined}>
          <Table.Header className={phoneSort ? "max-sm:sr-only" : ""}>
            {columns.map((c, i) => (
              <Table.Column key={c.id} id={c.id} allowsSorting={c.sortable !== false} isRowHeader={i === 0} className={`${hide(c)} ${align(c)}`}>
                {({ sortDirection }) => c.sortable === false ? c.label : (
                  <Table.SortableColumnHeader sortDirection={sortDirection} className={c.align === "right" ? "justify-end" : ""}>
                    {c.label}
                  </Table.SortableColumnHeader>
                )}
              </Table.Column>
            ))}
          </Table.Header>
          <Table.Body renderEmptyState={() => <p className="text-sm text-muted py-6 text-center">{empty}</p>}>
            {rows.map((r) => (
              <Table.Row key={r.id} id={r.id} className={`${onRowAction ? "cursor-pointer" : ""} ${rowClassName?.(r) ?? ""}`}>
                {columns.map((c) => <Table.Cell key={c.id} className={`${hide(c)} ${align(c)} ${fit(c)}`}>{renderCell(r, c.id)}</Table.Cell>)}
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Content>
      </Table.ScrollContainer>
    </Table>
  );
  return phoneSort ? <div><PhoneSort sort={sort} onSort={onSort} options={phoneSort} />{table}</div> : table;
}
