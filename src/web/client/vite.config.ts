import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Dev server proxies /api to `tidemark serve`'s Express backend (default port 4321),
// so `npm run dev` here gives hot-reload against a real running database.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": {
        target: process.env["TIDEMARK_API_PROXY"] ?? "http://localhost:4321",
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
