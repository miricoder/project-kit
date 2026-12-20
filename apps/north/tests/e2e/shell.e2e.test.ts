import { afterAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { closeBrowser, loadDemo, open, pageErrors, unlock } from "./helpers.ts";

const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
afterAll(closeBrowser);

describe("NORTH web shell", () => {
  it("Scenario: Show the 30 second story", async () => {
    for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const { ctx, page } = await open(vp);
      await loadDemo(page);
      for (const id of ["hero-story", "metric-net-liquidity", "metric-projected", "risk-card", "next-move-card", "next-trip-card", "metric-schengen"]) {
        const el = page.getByTestId(id);
        await expect(el.isVisible(), `${id} at ${vp.width}`).resolves.toBe(true);
      }
      const story = await page.getByTestId("hero-story").innerText();
      expect(story.length).toBeGreaterThan(20);
      await expect(page.getByTestId("net-liquidity-value").innerText()).resolves.toMatch(/\$\d/);
      const status = await page.getByTestId("status-strip").innerText();
      expect(status).toMatch(/online|offline/i);
      expect(status).toMatch(/data as of/i);
      expect(status).toMatch(/AI/);
      await page.getByTestId("metric-net-liquidity").getByRole("button", { name: /how is this calculated/i }).click();
      await expect(page.getByRole("dialog").innerText()).resolves.toMatch(/checking.*cash.*card/i);
      expect(pageErrors(page)).toEqual([]);
      await ctx.close();
    }
  });

  it("Scenario: Fit every primary view at phone width", async () => {
    for (const theme of ["dark", "light"] as const) {
      const { ctx, page } = await open({ width: 320, height: 720, theme });
      await loadDemo(page);
      await page.evaluate(await Promise.resolve(axeSource));
      for (const tab of ["Compass", "Forecast"]) {   // Workspace was retired in slice 93; its records are on Compass
        await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: tab }).click();
        const id = tab === "Compass" ? "today" : tab.toLowerCase();   // Compass keeps the today route and ids
        await page.getByTestId(`view-${id}`).waitFor();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${tab} ${theme} horizontal overflow`).toBeLessThanOrEqual(0);
        await expect(page.getByTestId(`primary-total-${id}`).isVisible()).resolves.toBe(true);
        const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, summary, [tabindex]:not([tabindex='-1'])")]
          .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; })
          // WCAG 2.5.8: a control's target includes its wrapping <label>.
          .filter((e) => { const t = e.closest("label") ?? e; const r = t.getBoundingClientRect(); return r.width < 44 || r.height < 44; })
          .map((e) => `${e.tagName}:${(e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
        expect(small, `${tab} ${theme} targets under 44px`).toEqual([]);
        const results = await page.evaluate(async () => (window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<{ violations: Array<{ id: string; nodes: Array<{ target: string[] }> }> }> } })
          .axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } }));
        expect(results.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`), `${tab} ${theme} axe`).toEqual([]);
      }
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      const ring = await page.evaluate(() => { const s = getComputedStyle(document.activeElement!); return { o: s.outlineStyle, w: parseFloat(s.outlineWidth), b: s.boxShadow }; });
      expect(ring.o !== "none" && ring.w >= 2 || ring.b !== "none", "visible focus indicator").toBe(true);
      expect(pageErrors(page)).toEqual([]);
      await ctx.close();
    }
  });

  it("Scenario: Reach every primary action by keyboard", async () => {
    const { ctx, page } = await open({ width: 1280, height: 800 });
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter"); // skip link or first control should be operable
    await loadDemo(page);
    const names: string[] = [];
    await page.locator("body").focus();
    for (let i = 0; i < 60; i++) {   // Compass holds the Money hub since slice 93
      await page.keyboard.press("Tab");
      names.push(await page.evaluate(() => { const e = document.activeElement as HTMLElement | null; return (e?.getAttribute("aria-label") ?? e?.innerText ?? "").trim(); }));
    }
    for (const want of [/^Compass/, /^Forecast/, /^Settings/, /quick add/i, /search/i]) expect(names.some((n) => want.test(n)), String(want)).toBe(true);
    await page.keyboard.press("Control+k");
    const palette = page.getByRole("dialog", { name: /command palette/i });
    await palette.waitFor();
    await page.keyboard.type("forecast");
    await page.keyboard.press("Enter");
    await page.getByTestId("view-forecast").waitFor();
    await page.keyboard.press("Control+k");
    await palette.waitFor();
    await palette.getByRole("combobox").pressSequentially("Cafe Synthetic");
    await page.getByRole("option", { name: /Cafe Synthetic/ }).first().waitFor();
    await page.keyboard.press("Enter");
    await page.getByTestId("money-hub").locator(".highlight").filter({ hasText: "Cafe Synthetic" }).first().waitFor();
    const url = page.url();
    expect(url).toMatch(/#\/(today|forecast)$/);
    expect(decodeURIComponent(url)).not.toMatch(/cafe|synthetic|\d+\.\d{2}|\$/i);
    expect(pageErrors(page)).toEqual([]);
    await ctx.close();
  });

  it("Scenario: Add a bounded custom module", async () => {
    const { ctx, page } = await open({ width: 1280, height: 800 });
    await loadDemo(page);
    await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Compass" }).click();   // custom modules are on Compass (slice 93)
    await expect(page.getByTestId("custom-module-card").count()).resolves.toBe(0);
    await page.getByTestId("money-modules").locator("summary").click();
    await page.getByRole("button", { name: /new module/i }).click();
    const form = page.getByRole("form", { name: /new module/i });
    await form.getByLabel("Module name").fill("<script>alert(1)</script>");
    await form.getByLabel("Field 1 label").fill("Session");
    await form.getByRole("button", { name: /create module/i }).click();
    await expect(form.getByRole("alert").innerText()).resolves.toMatch(/executable or markup/i);
    await form.getByLabel("Module name").fill("Fitness");
    await form.getByLabel("Field 1 type").selectOption("text");
    await form.getByRole("button", { name: /add field/i }).click();
    await form.getByLabel("Field 2 label").fill("Minutes");
    await form.getByLabel("Field 2 type").selectOption("number");
    await form.getByLabel("Metric widget").check();
    await form.getByRole("button", { name: /create module/i }).click();
    const card = page.getByTestId("custom-module-card").filter({ hasText: "Fitness" });
    await card.waitFor();
    await card.getByLabel("Session").fill("Intervals");
    await card.getByLabel("Minutes").fill("35");
    await card.getByRole("button", { name: /add entry/i }).click();
    await card.getByText("Intervals").waitFor();
    expect(await page.evaluate(() => document.querySelectorAll("script:not([src])").length)).toBe(0);
    await ctx.setOffline(true);
    await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Forecast" }).click();
    await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Compass" }).click();
    await card.getByText("Intervals").waitFor();
    await ctx.setOffline(false);
    await page.reload();
    await unlock(page);
    await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Compass" }).click();
    await page.getByTestId("custom-module-card").filter({ hasText: "Fitness" }).getByText("Intervals").waitFor();
    expect(pageErrors(page)).toEqual([]);
    await ctx.close();
  });
});
