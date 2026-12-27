import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/space-grotesk/wght.css";
import "./index.css";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { DEMO } from "./demo/demo.js";
import { applyLook } from "./hooks/useLook.js";

applyLook();
window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener("change", () => applyLook());

const show = () => createRoot(document.getElementById("root")).render(<App />);
// spelled out, not DEMO, so the normal build leaves the file out
if (import.meta.env.MODE === "demo") import("./demo/start.js").then((m) => m.startDemo()).then(show);
else show();
if (!DEMO && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => { /* not on HTTPS/localhost */ });
