import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: { chunkSizeWarningLimit: 1500 }, // ponytail: one bundle is fine on a LAN
  server: { proxy: { "/api": "http://localhost:3000" } },
});
