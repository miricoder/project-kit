import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { TestProject } from "vitest/node";
import { serve } from "./server.ts";

const web = fileURLToPath(new URL("../../apps/web/", import.meta.url));

export default async function setup(project: TestProject) {
  execFileSync("npx", ["vite", "build", "--logLevel", "error"], { cwd: web, stdio: "inherit" });
  const { server, url } = await serve(web + "dist");
  project.provide("baseURL", url);
  return () => new Promise<void>((done) => server.close(() => done()));
}

declare module "vitest" { export interface ProvidedContext { baseURL: string } }
