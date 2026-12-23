import { ROOF } from "../components/Mark.jsx";

// The tab icon: the logo in your own colours (public/icon.svg has the defaults). The roof follows the browser's light or dark theme.
export const markIcon = (a, b) => "data:image/svg+xml," + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="4 3 40 40"><style>path{stroke:#1b1d23}@media(prefers-color-scheme:dark){path{stroke:#f1f2f5}}</style>` +
  `<path d="${ROOF}" fill="none" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><rect x="10.5" y="27" width="12" height="12" rx="3.4" fill="${a}"/><rect x="25.5" y="27" width="12" height="12" rx="3.4" fill="${b}"/></svg>`);
