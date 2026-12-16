import { defineConfig } from "vitest/config";
import base from "./vitest.config.ts";

export default defineConfig({
  resolve: base.resolve,
  test: {
    include: ["tests/e2e/**/*.e2e.test.ts"], exclude: ["**/node_modules/**"],
    globalSetup: ["/tmp/claude-0/-home-user-project-kit/b246a2c8-b580-51b5-9fcb-e03a9992a2dc/scratchpad/live-setup.ts"], testTimeout: 120_000, hookTimeout: 180_000, // Three files at a time (slice 46): each uses its own browser context; only server.e2e touches the shared API.
    fileParallelism: true, maxWorkers: 3,
  },
});
