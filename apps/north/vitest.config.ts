import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@north/domain": r("./packages/domain/src/index.ts"),
      "@north/release-gate": r("./packages/release-gate/src/index.ts"),
      "@north/test-fixtures": r("./packages/test-fixtures/src/index.ts"),
      "@north/storage": r("./packages/storage/src/index.ts"),
      "@north/ai": r("./packages/ai/src/index.ts"),
    },
  },
  test: {
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
    exclude: ["tests/e2e/**", "**/node_modules/**"],
  },
});
