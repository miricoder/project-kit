import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [react()],
  base: "./",
  resolve: {
    alias: {
      "@north/domain": r("../../packages/domain/src/index.ts"),
      "@north/test-fixtures": r("../../packages/test-fixtures/src/index.ts"),
    },
  },
  build: { outDir: "dist", sourcemap: false, assetsInlineLimit: 0, target: "es2022" },
  server: { port: 5173 },
});
