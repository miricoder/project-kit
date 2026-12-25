import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { allDemos, DEMOS, WHATS_NEW } from "../../apps/web/src/tour/steps.ts";
import { sampleDay } from "../../apps/web/src/tour/sample.ts";

/**
 * Slice 109: the walkthrough must keep up with the app. The e2e (tests/e2e/tour109) plays every step; this test makes
 * every new backlog slice add its "What's new" line, so no slice can finish without updating the walkthrough.
 */
describe("Show me around stays current", () => {
  it("has a What's new line for the newest slice in the backlog", () => {
    const backlog = readFileSync(new URL("../../docs/backlog.md", import.meta.url), "utf8");
    const newest = Math.max(...[...backlog.matchAll(/^## Slice (\d+)/gm)].map((m) => Number(m[1])));
    expect(WHATS_NEW[0]!.slice, `docs/backlog.md has slice ${newest}: add it to WHATS_NEW in apps/web/src/tour/steps.ts, with a step that shows it`).toBeGreaterThanOrEqual(newest);
    expect(WHATS_NEW.map((w) => w.slice)).toEqual([...WHATS_NEW.map((w) => w.slice)].sort((a, b) => b - a));
  });

  it("covers every tab of the Release 1 layout, and the Archive", () => {
    const gone = new Set(DEMOS.flatMap((d) => d.steps.map((s) => s.go)));
    for (const t of ["today", "timeline", "money", "trips", "settings", "data", "archive"]) expect(gone.has(t as never), `no step on ${t}`).toBe(true);
  });

  it("keeps demos short and every step id unique", () => {
    const ids = allDemos().flatMap((d) => d.steps.map((s) => s.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const d of allDemos()) { expect(d.steps.length).toBeGreaterThan(0); expect(d.steps.length).toBeLessThanOrEqual(8); }
    for (const s of allDemos().flatMap((d) => d.steps)) { expect(s.target.length).toBeGreaterThan(0); expect(s.body.length).toBeLessThan(240); }
  });

  it("builds the sample day from synthetic data only, marked as a demo", () => {
    const ws = sampleDay("2027-03-03", new Date("2027-03-03T11:00:00"));
    expect(ws.demo).toBe(true);
    expect(ws.windows!.some((w) => w.id === "tour-w2" && w.start <= "2027-03-03T11:00" && "2027-03-03T11:00" < w.end)).toBe(true);
    expect(ws.planItems!.filter((i) => i.windowId === "tour-w2").length).toBe(3);
    expect(JSON.stringify(ws)).not.toMatch(/@(?!example\.)[a-z]+\.[a-z]/i);
  });
});
