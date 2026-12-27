import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The demo with a sign-in is only for people you give it to, so search engines are asked to leave it out
function demoSignIn(mode) {
  if (mode !== "demo") return null;
  const { VITE_DEMO_EMAIL: email, VITE_DEMO_PASSWORD: password } = loadEnv(mode, process.cwd(), "VITE_DEMO_");
  if (!email !== !password) throw new Error("The demo's sign-in needs both VITE_DEMO_EMAIL and VITE_DEMO_PASSWORD, or neither");
  return email && { name: "demo-noindex", transformIndexHtml: () => [{ tag: "meta", attrs: { name: "robots", content: "noindex, nofollow" }, injectTo: "head" }] };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), demoSignIn(mode)],
  build: { chunkSizeWarningLimit: 1500 }, // one bundle is fine on a LAN
  server: { proxy: { "/api": "http://localhost:3000" } },
}));
