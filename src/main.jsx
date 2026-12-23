import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/space-grotesk/wght.css";
import "./index.css";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { applyLook } from "./hooks/useLook.js";

applyLook();
window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener("change", () => applyLook());

createRoot(document.getElementById("root")).render(<App />);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => { /* not on HTTPS/localhost */ });
