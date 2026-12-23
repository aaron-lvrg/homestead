// The hide-amounts button for text we didn't write, such as a chat answer: anything that looks like money becomes dots.
// Dates, years and "3 bills" stay.
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const hideFigures = (text, symbol = "£") => text.replace(
  new RegExp(`(?:[£$€¥]|${esc(symbol)})\\s?-?\\d[\\d,.]*\\d*k?|\\d[\\d,.]*k?\\s?(?:[£€¥]|${esc(symbol)}|(?:GBP|USD|EUR|pounds|dollars|euros)\\b)|\\b\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\b\\d+\\.\\d{2}\\b|\\b(?!(?:19|20)\\d\\d\\b)\\d{4,}\\b`, "gi"),
  (m) => `${symbol}••••${/[.,]$/.test(m) ? m.at(-1) : ""}`);
