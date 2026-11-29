import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [react(), {
    // Stamp the service worker with a hash of the built shell so each release gets a new cache.
    name: "north-sw-version", apply: "build",
    writeBundle(opts) {
      const dir = opts.dir!;
      const html = readFileSync(`${dir}/index.html`, "utf8");
      const sw = readFileSync(`${dir}/sw.js`, "utf8");
      writeFileSync(`${dir}/sw.js`, sw.replace("__BUILD__", createHash("sha256").update(html).digest("hex").slice(0, 12)));
    },
  }],
  base: "./",
  resolve: {
    alias: {
      "@north/domain": r("../../packages/domain/src/index.ts"),
      "@north/test-fixtures": r("../../packages/test-fixtures/src/index.ts"),
      "@north/storage": r("../../packages/storage/src/index.ts"),
      "@north/ai": r("../../packages/ai/src/index.ts"),
    },
  },
  build: { outDir: "dist", sourcemap: false, assetsInlineLimit: 0, target: "es2022" },
  server: { port: 5173 },
});
