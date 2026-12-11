import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";

describe("production runtime", () => {
  it("the API and every package it loads run under plain Node type-stripping (as in the Docker image)", () => {
    const root = new URL("../..", import.meta.url).pathname;
    const out = execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e",
      "const m = await import('./apps/api/src/app.ts'); console.log(typeof m.buildApp, typeof m.connectMongo)"],
      { cwd: root, encoding: "utf8", input: "", timeout: 60_000 });
    expect(out.trim()).toBe("function function");
  });
});
