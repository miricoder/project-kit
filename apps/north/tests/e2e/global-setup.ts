import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { TestProject } from "vitest/node";
import { serve } from "./server.ts";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { buildApp, connectMongo } from "../../apps/api/src/app.ts";
import { createHash } from "node:crypto";
import { mockModel } from "./mock-model.ts";

export const E2E_OWNER_TOKEN = "e2e-synthetic-owner-enrollment-token-0001";

const web = fileURLToPath(new URL("../../apps/web/", import.meta.url));

export default async function setup(project: TestProject) {
  // Vitest sets NODE_ENV=test; build exactly what ships (production React, service worker on).
  execFileSync("npx", ["vite", "build", "--logLevel", "error", "--mode", "production"], { cwd: web, stdio: "inherit", env: { ...process.env, NODE_ENV: "production" } });
  const { server, url } = await serve(web + "dist");
  project.provide("baseURL", url);
  // The real API serving the same PWA, backed by a real MongoDB replica set (synthetic data only).
  const repl = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  const client = await connectMongo(repl.getUri());
  const port = 40000 + Math.floor(Math.random() * 20000);
  const origin = `http://localhost:${port}`;
  const api = await buildApp({ env: "test", dbName: "north_test_e2e", client, origin, staticDir: web + "dist", model: mockModel,
    owners: [{ ownerId: "owner", tokenSha256: createHash("sha256").update(E2E_OWNER_TOKEN).digest("hex") }], sessionTtlMs: 3_600_000, backupRetentionDays: 0 });
  await api.app.listen({ host: "127.0.0.1", port });
  project.provide("apiURL", origin);
  project.provide("ownerToken", E2E_OWNER_TOKEN);
  return async () => { await new Promise<void>((done) => server.close(() => done())); await api.close(); await repl.stop(); };
}

declare module "vitest" { export interface ProvidedContext { baseURL: string; apiURL: string; ownerToken: string } }
