import { defineConfig } from "vitest/config";
import base from "./vitest.config.ts";

export default defineConfig({
  resolve: base.resolve,
  test: {
    include: ["tests/e2e/**/*.e2e.test.ts"], exclude: ["**/node_modules/**"],
    globalSetup: ["tests/e2e/global-setup.ts"], testTimeout: 120_000, hookTimeout: 180_000, fileParallelism: false,
  },
});
