import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** The live site is built from the repository-root vercel.json; it must carry the same headers as NORTH's own. */
const csp = (p: string) => (JSON.parse(readFileSync(p, "utf8")) as { headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }> })
  .headers.flatMap((h) => h.headers.filter((x) => x.key === "Content-Security-Policy").map((x) => `${h.source} ${x.value}`));

describe("Vercel security headers", () => {
  it.runIf(existsSync("../../vercel.json"))("the root vercel.json has NORTH's Content-Security-Policy", () => {
    expect(csp("../../vercel.json")).toEqual(csp("vercel.json"));
    expect(csp("vercel.json").join()).not.toMatch(/'unsafe-inline'|'unsafe-eval'/);
  });
});
