import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

// The console is served at /app/, under the landing in site/. In dev, the
// landing's files (fonts, favicon) are served by Vite as the public dir.
export default defineConfig(({ command }) => ({
  base: "/app/",

  publicDir: command === "serve" ? "site" : false,
  plugins: [react(), tailwindcss()],
  resolve: { dedupe: ["react", "react-dom"], alias: { "@": path.resolve(import.meta.dirname, "src") } },
  build: { outDir: "dist/app", emptyOutDir: true, chunkSizeWarningLimit: 1200 },
}));
