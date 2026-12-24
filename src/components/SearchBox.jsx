import { SearchField } from "@heroui/react";

export function SearchBox({ label, value, onChange }) {
  return (
    <SearchField aria-label={label} value={value} onChange={onChange} className="w-full sm:w-72 shrink-0">
      <SearchField.Group>
        <SearchField.SearchIcon />
        <SearchField.Input placeholder={label} />
        <SearchField.ClearButton />
      </SearchField.Group>
    </SearchField>
  );
}
