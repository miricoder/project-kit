import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Every push to the north branch used to build 4 Vercel projects and use up the free plan's daily builds. The
 * ignoreCommand in NORTH's vercel.json builds only the project whose production domain is NORTH's (exit 1 = build,
 * exit 0 = skip; an unknown domain still builds, so NORTH is never skipped by mistake).
 */
const rule = (p: string) => (JSON.parse(readFileSync(p, "utf8")) as { ignoreCommand?: string }).ignoreCommand ?? "";
const exitOf = (cmd: string, url: string | undefined) => {
  const env = { ...process.env }; delete env.VERCEL_PROJECT_PRODUCTION_URL; if (url !== undefined) env.VERCEL_PROJECT_PRODUCTION_URL = url;
  try { execFileSync("sh", ["-c", cmd], { env }); return 0; } catch (e) { return (e as { status: number }).status; }
};

describe("Vercel builds only NORTH on NORTH pushes", () => {
  it("NORTH builds; other projects reading NORTH's config skip", () => {
    const r = rule("vercel.json");
    expect(exitOf(r, "north-blush.vercel.app")).toBe(1);
    expect(exitOf(r, undefined)).toBe(1);
    expect(exitOf(r, "")).toBe(1);
    expect(exitOf(r, "project-kit-api.vercel.app")).toBe(0);
    expect(exitOf(r, "api-miricoders-projects.vercel.app")).toBe(0);
  });
  it.runIf(existsSync("../../vercel.json"))("the root and pankra configs carry the rules", () => {
    expect(rule("../../vercel.json")).toBe(rule("vercel.json"));
    expect(rule("../pankra/vercel.json")).toBe("git diff --quiet HEAD^ HEAD -- .");
  });
});
