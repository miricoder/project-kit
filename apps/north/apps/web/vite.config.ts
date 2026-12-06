import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";

/** Short commit id of what is being built: Vercel provides it; locally ask git. */
function buildId(): string {
  const fromVercel = process.env.VERCEL_GIT_COMMIT_SHA;
  if (fromVercel) return fromVercel.slice(0, 7);
  try { return execSync("git rev-parse --short=7 HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return "dev"; }
}
const BUILD = buildId();
import { fileURLToPath } from "node:url";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  define: { __NORTH_BUILD__: JSON.stringify(BUILD) },
  plugins: [react(), {
    // Stamp the service worker with a hash of the built shell so each release gets a new cache.
    name: "north-sw-version", apply: "build",
    writeBundle(opts) {
      const dir = opts.dir!;
      const html = readFileSync(`${dir}/index.html`, "utf8");
      const sw = readFileSync(`${dir}/sw.js`, "utf8");
      writeFileSync(`${dir}/sw.js`, sw.replace("__BUILD__", createHash("sha256").update(html).digest("hex").slice(0, 12)));
      writeFileSync(`${dir}/version.json`, JSON.stringify({ build: BUILD, builtAt: new Date().toISOString() }) + "\n");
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
