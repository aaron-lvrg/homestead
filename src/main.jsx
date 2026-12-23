import { createRoot } from "react-dom/client";
// The fonts are bundled with the app (no requests to Google)
import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/space-grotesk/wght.css";
import "./index.css";
import App from "./App.jsx";
import { applyLook } from "./ui.jsx";

applyLook();
window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener("change", () => applyLook());

createRoot(document.getElementById("root")).render(<App />);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => { /* not on HTTPS/localhost */ });
