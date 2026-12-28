import { useEffect, useId, useRef, useState } from "react";
import { Input, Label, ListBox, Select } from "@heroui/react";
import { PALETTE } from "../../shared/colors.js";
import { Dot } from "./Mark.jsx";

// Text/number input that saves on blur or Enter, not on every keystroke.
// show: how to print the value while it isn't being typed in, e.g. "£2,850.00" for 2850.
export function CommitInput({ value, onCommit, type = "text", label, className = "", placeholder, prefix, show }) {
  const [v, setV] = useState(value ?? "");
  useEffect(() => setV(value ?? ""), [value]);
  const justClicked = useRef(false); // the figure you click isn't laid out like the one you then edit, so the first click selects it all
  const commit = () => {
    const out = type === "number" ? (v === "" ? null : Number(v)) : v;
    if (out !== (value ?? (type === "number" ? null : ""))) onCommit(out);
  };
  return (
    <div className={`relative ${className}`}>
      <Input aria-label={label} type={type} step={type === "number" ? "0.01" : undefined} inputMode={type === "number" ? "decimal" : undefined}
        value={v} placeholder={placeholder} className={`w-full peer ${prefix ? "pl-7" : ""} ${type === "number" ? "tabular-nums" : ""} ${show ? "not-focus:text-transparent not-focus:placeholder:text-transparent" : ""}`}
        onChange={(e) => setV(e.target.value)} onBlur={commit}
        onFocus={() => { justClicked.current = !!show; }}
        onClick={(e) => { if (justClicked.current) e.currentTarget.select(); justClicked.current = false; }}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
      {prefix && <span className={`absolute left-3 top-1/2 -translate-y-1/2 text-muted text-sm pointer-events-none ${show ? "hidden peer-focus:block" : ""}`}>{prefix}</span>}
      {show && <span aria-hidden className={`absolute inset-0 px-3 flex items-center justify-end text-sm tabular-nums pointer-events-none peer-focus:hidden ${v === "" ? "text-muted" : ""}`}>
        {v === "" ? placeholder : show(v)}</span>}
    </div>
  );
}

// Text in a box that's saved when you leave it. Follows the saved copy when the other person changes it, unless you've typed
// something or yours didn't save.
export function useDraft(saved, save) {
  const [text, setText] = useState(saved);
  const [was, setWas] = useState(saved);
  const [unsaved, setUnsaved] = useState(false);
  if (was !== saved) { setWas(saved); if (text === was && !unsaved) setText(saved); }
  const commit = async () => {
    const next = text.trim();
    setText(next);
    if (next === saved.trim() && !unsaved) return;
    setUnsaved(false);
    try { await save(next); } catch { setUnsaved(true); }
  };
  return [text, setText, commit];
}

// options: [{ id, label, color }]. A color puts a dot before the label.
export function Pick({ label, value, onChange, options, hideLabel, className = "", placeholder = "Choose…" }) {
  return (
    <Select className={className} aria-label={label} value={value ?? null} placeholder={placeholder}
      onChange={(k) => onChange(k)}>
      {!hideLabel && <Label>{label}</Label>}
      <Select.Trigger><Select.Value /><Select.Indicator /></Select.Trigger>
      <Select.Popover>
        <ListBox>
          {options.map((o) => (
            <ListBox.Item key={o.id} id={o.id} textValue={o.label}>{o.color ? <span className="flex items-center gap-2 min-w-0"><Dot color={o.color} /><span className="truncate">{o.label}</span></span> : o.label}<ListBox.ItemIndicator /></ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}

// A field inside FormModal: plain named input so FormData picks it up.
export function Field({ label, name, type = "text", defaultValue, required, hint, placeholder, min, step, ...rest }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <Input {...rest} id={id} name={name} type={type} defaultValue={defaultValue ?? ""} required={required} placeholder={placeholder}
        min={min} step={step ?? (type === "number" ? "0.01" : undefined)} inputMode={type === "number" ? "decimal" : undefined} />
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </div>
  );
}

export function SelectField({ label, name, options, defaultValue, onChange, hint }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <select id={id} name={name} defaultValue={defaultValue} onChange={onChange && ((e) => onChange(e.target.value))} className="picker">
        {options.map((o) => <option key={o.id} value={o.id} disabled={o.disabled}>{o.label}</option>)}
      </select>
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </div>
  );
}

// Swatch picker that posts its value with the surrounding form.
export function ColorField({ label, name, defaultValue, onChange, colors = PALETTE }) {
  const [value, setValue] = useState(defaultValue || colors[0].id);
  const pick = (id) => { setValue(id); onChange?.(id); };
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium mb-2">{label}</legend>
      {name && <input type="hidden" name={name} value={value} />}
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
        {colors.map((c) => (
          <button key={c.id} type="button" role="radio" aria-checked={value === c.id} aria-label={c.label} title={c.label}
            onClick={() => pick(c.id)}
            className={`size-8 swatch transition-[box-shadow] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
              value === c.id ? "shadow-[0_0_0_2px_var(--surface),0_0_0_4px_var(--foreground)]" : ""}`}
            style={{ background: c.hex }} />
        ))}
      </div>
    </fieldset>
  );
}
