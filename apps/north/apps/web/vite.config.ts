import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { crc32 } from "node:zlib";
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";

/** Short commit id of what is being built: Vercel provides it; locally ask git. */
function buildId(): string {
  const fromVercel = process.env.VERCEL_GIT_COMMIT_SHA;
  if (fromVercel) return fromVercel.slice(0, 7);
  try { return execSync("git rev-parse --short=7 HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return "dev"; }
}
const BUILD = buildId();

/** A plain (stored) zip, for the NORTH Time Coach skill Claude takes as an upload (slice 33). */
function zip(files: Array<{ name: string; data: Buffer }>): Buffer {
  const local: Buffer[] = [], central: Buffer[] = [];
  let offset = 0;
  const DATE = ((2026 - 1980) << 9) | (12 << 5) | 11;
  for (const f of files) {
    const name = Buffer.from(f.name, "utf8"), crc = crc32(f.data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(0, 8);
    h.writeUInt16LE(0, 10); h.writeUInt16LE(DATE, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(f.data.length, 18); h.writeUInt32LE(f.data.length, 22); h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(0, 10);
    c.writeUInt16LE(0, 12); c.writeUInt16LE(DATE, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(f.data.length, 20); c.writeUInt32LE(f.data.length, 24); c.writeUInt16LE(name.length, 28);
    c.writeUInt32LE(offset, 42);
    local.push(h, name, f.data); central.push(c, name);
    offset += h.length + name.length + f.data.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, cd, end]);
}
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
      writeFileSync(`${dir}/north-time-coach.zip`, zip([{ name: "north-time-coach/SKILL.md", data: readFileSync(r("../../skills/north-time-coach/SKILL.md")) }]));
      // Slice 143: the on-phone receipt reader (Tesseract) and its English data, served from NORTH itself.
      const req = createRequire(import.meta.url), pkg = (n: string) => dirname(req.resolve(`${n}/package.json`));
      mkdirSync(`${dir}/ocr`, { recursive: true });
      copyFileSync(`${pkg("tesseract.js")}/dist/worker.min.js`, `${dir}/ocr/worker.min.js`);
      for (const f of ["tesseract-core-simd-lstm.wasm.js", "tesseract-core-lstm.wasm.js"]) copyFileSync(`${pkg("tesseract.js-core")}/${f}`, `${dir}/ocr/${f}`);
      copyFileSync(`${pkg("@tesseract.js-data/eng")}/4.0.0_best_int/eng.traineddata.gz`, `${dir}/ocr/eng.traineddata.gz`);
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
