import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { TestProject } from "vitest/node";
import { serve } from "./server.ts";

const web = fileURLToPath(new URL("../../apps/web/", import.meta.url));

export default async function setup(project: TestProject) {
  // Vitest sets NODE_ENV=test; build exactly what ships (production React, service worker on).
  execFileSync("npx", ["vite", "build", "--logLevel", "error", "--mode", "production"], { cwd: web, stdio: "inherit", env: { ...process.env, NODE_ENV: "production" } });
  const { server, url } = await serve(web + "dist");
  project.provide("baseURL", url);
  return () => new Promise<void>((done) => server.close(() => done()));
}

declare module "vitest" { export interface ProvidedContext { baseURL: string } }
