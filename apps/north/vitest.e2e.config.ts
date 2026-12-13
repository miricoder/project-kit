import { defineConfig } from "vitest/config";
import base from "./vitest.config.ts";

export default defineConfig({
  resolve: base.resolve,
  test: {
    include: ["tests/e2e/**/*.e2e.test.ts"], exclude: ["**/node_modules/**"],
    globalSetup: ["tests/e2e/global-setup.ts"], testTimeout: 120_000, hookTimeout: 180_000, // Three files at a time (slice 46): each uses its own browser context; only server.e2e touches the shared API.
    fileParallelism: true, maxWorkers: 3,
  },
});
