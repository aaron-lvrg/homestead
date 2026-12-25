// Which of the two has this name ("Sam Taylor" is Sam)? "" if neither or it could be both.
export function personNamed(name, people) {
  const words = (s) => String(s ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  const full = words(name);
  const fits = ["a", "b"].filter((k) => { const w = words(people[k]); return w.length > 0 && w.every((x, i) => full[i] === x); });
  return fits.length === 1 ? fits[0] : "";
}
