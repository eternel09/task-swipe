/// <reference types="vitest" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// Single self-contained HTML output: JS, CSS and fonts are all inlined.
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  build: { target: "es2020", assetsInlineLimit: 100_000_000, chunkSizeWarningLimit: 5000 },
  server: { proxy: { "/api": "http://localhost:8000" } },
  test: { environment: "node", include: ["tests/**/*.test.ts"] },
});
