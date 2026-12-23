// Colours from the ledger-and-coins world. Mid-tones so they read on both light and dark surfaces.
export const PALETTE = [
  { id: "brass", label: "Brass", hex: "#c8902e" },
  { id: "terracotta", label: "Terracotta", hex: "#c8553d" },
  { id: "sage", label: "Sage", hex: "#6b9a6e" },
  { id: "slate", label: "Slate blue", hex: "#5b7fa6" },
  { id: "plum", label: "Plum", hex: "#8e5f8f" },
  { id: "teal", label: "Teal", hex: "#3f9a96" },
  { id: "rose", label: "Rose", hex: "#c46b84" },
];
// Extra colours for account cards, closer to real bank cards. Kept out of PALETTE so pots' automatic colours don't shift.
const CARD_COLORS = [...PALETTE,
  { id: "coral", label: "Coral", hex: "#f0594a" }, { id: "purple", label: "Purple", hex: "#55308f" },
  { id: "blue", label: "Blue", hex: "#2a8fd0" }, { id: "navy", label: "Navy", hex: "#24476f" },
  { id: "green", label: "Green", hex: "#2f9160" }, { id: "charcoal", label: "Charcoal", hex: "#3a3f48" },
];
const HEX = Object.fromEntries(CARD_COLORS.map((c) => [c.id, c.hex]));
// A pot without a chosen colour gets one from its position, so colours stay stable and varied.
export const potColor = (pot, index = 0) => HEX[pot?.color] || PALETTE[index % PALETTE.length].hex;
export const colorHex = (id, fallback) => HEX[id] || fallback;
