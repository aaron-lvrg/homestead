const plain = (text) => String(text ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// Whether every word typed is somewhere in the row, in any order. "netflix joint" and "£1,200" both work.
export function matches(query, texts) {
  const row = plain(texts.filter(Boolean).join(" "));
  return plain(query).split(/\s+/).filter(Boolean).every((word) => row.includes(/\d/.test(word) ? word.replace(/[^\p{L}\d.:/-]/gu, "") : word));
}
export const amountText = (amount) => Math.abs(Number(amount)).toFixed(2);
