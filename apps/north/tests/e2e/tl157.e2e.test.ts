import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, yesStarted } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 157 (FEAT-PLAN-002 Figure 2): the timeline as designed: blocks with a time pill and a cost pill, chips with their
 * kind and cost, a footer with the legend and + Plan / + Break / + Focus session, and the Time Currency panel
 * (hours left, time value left, productivity, resets in, Complete now, Pause day, history) beside it, or under it on a phone.
 * Synthetic demo only, 3 Mar 2027.
 */
const nav = (page: Page) => page.locator('nav[aria-label="Primary"]:visible');
const flat = (t: string) => t.replace(/\s+/g, " ").trim();
const mode = async (page: Page) => {
  await nav(page).getByRole("link", { name: "Plan" }).click();
  const tab = page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" });
  if ((await tab.getAttribute("aria-pressed")) !== "true") await tab.click();
  await page.getByTestId("view-windows").waitFor();
};

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: The timeline shows blocks with time and cost, chips with kind and cost, and the Time Currency panel", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      try {
        await page.clock.setFixedTime(new Date("2027-03-03T09:00:00"));
        await page.goto(baseURL() + "/");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
        await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
        await mode(page);
        await page.getByTestId("start-window").click();
        await page.getByLabel("Or minutes").fill("120");
        await page.getByTestId("start-go").click();
        const f = page.getByRole("form", { name: "Add a plan" });
        for (const p of ["Inbox zero", "Client strategy deep dive"]) { await f.getByLabel("New plan").fill(p); await f.getByRole("button", { name: "Add", exact: true }).click(); }
        await page.getByTestId("pc-row").filter({ hasText: "Client strategy deep dive" }).waitFor();
        // A cost on one plan, with the bulk panel.
        await page.getByTestId("pc-select-mode").click();
        await page.getByTestId("pc-row").filter({ hasText: "Inbox zero" }).getByTestId("pc-select").check();
        const bulk = page.getByTestId("pc-wrap").getByTestId("bulk-panel");
        await bulk.getByTestId("bulk-cost").fill("12");
        await bulk.getByTestId("bulk-apply").click();
        await page.getByTestId("pc-row").filter({ hasText: "Inbox zero" }).getByTestId("pc-cost").filter({ hasText: "$12" }).waitFor();
        await page.getByTestId("pc-select-mode").click();

        await page.getByTestId("layout-timeline").click();
        const win = page.getByTestId("dense-window").filter({ has: page.getByTestId("dense-chip").filter({ hasText: "Inbox zero" }) });
        await win.waitFor();
        // The window card is the Cards view; the timeline has its own blocks.
        await expect(page.getByTestId("plan-card").count()).resolves.toBe(0);
        await expect(win.getByTestId("dense-dur").innerText()).resolves.toBe("2h");
        await expect(win.getByTestId("dense-cost").innerText()).resolves.toBe("$12");
        const chip = (t: string) => win.getByTestId("dense-chip").filter({ hasText: t });
        await expect(chip("Inbox zero").locator(".p-kind").innerText()).resolves.toMatch(/0\.7×$/);
        await expect(chip("Inbox zero").locator(".p-cost").innerText()).resolves.toBe("$12");
        await expect(chip("Client strategy deep dive").locator(".p-kind").innerText()).resolves.toMatch(/1\.4×$/);

        // Footer: legend and the three quick adds.
        const foot = page.getByTestId("tl-foot");
        expect(flat(await foot.getByTestId("dense-legend").innerText())).toContain("Shallow work 1");
        await foot.getByTestId("tl-add-plan").click();
        await expect.poll(() => page.locator("#qa-input").evaluate((e) => e === document.activeElement)).toBe(true);
        await foot.getByTestId("tl-add-break").click();
        await page.getByTestId("start-go").waitFor();
        await expect(page.getByTestId("start-go").innerText()).resolves.toBe("Start rest");
        await page.keyboard.press("Escape");
        await foot.getByTestId("tl-add-focus").click();
        await expect(page.getByTestId("start-go").innerText()).resolves.toMatch(/^Start · /);
        await page.keyboard.press("Escape");

        // The Time Currency panel: beside the timeline on a computer, under it on a phone.
        const panel = page.getByTestId("tc-panel");
        await panel.scrollIntoViewIfNeeded();
        expect(flat(await panel.getByTestId("tcp-left").innerText())).toMatch(/Not planned yet .*% of your waking day/);
        expect(flat(await panel.getByTestId("tcp-used").innerText())).toContain("Planned time used");
        expect(flat(await panel.getByTestId("tcp-score").innerText())).toContain("Productivity");
        await expect(panel.getByTestId("tcp-reset").innerText()).resolves.toBe("Resets in 15h");
        const pb = (await panel.boundingBox())!, wb = (await win.boundingBox())!;
        if (phone) expect(pb.y).toBeGreaterThan(wb.y + wb.height - 1);
        else expect(pb.x).toBeGreaterThan(wb.x + wb.width - 1);
        // Nothing timing: Complete now and Pause day wait.
        await expect(panel.getByTestId("tcp-complete").isDisabled()).resolves.toBe(true);
        await expect(panel.getByTestId("tcp-pause").isDisabled()).resolves.toBe(true);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/tl157-${device}.png`, fullPage: true });

        // Start a chip: the panel can pause it and complete it.
        await chip("Client strategy deep dive").getByTestId("dense-start").click();
        await chip("Client strategy deep dive").getByTestId("dense-stop").waitFor();
        await expect(panel.getByTestId("tcp-pause").isDisabled()).resolves.toBe(false);
        expect(flat(await panel.innerText())).toContain("Timing: Client strategy deep dive");
        await panel.getByTestId("tcp-pause").click();
        await yesStarted(page);
        await page.getByTestId("stop-note").getByTestId("stop-later").click();
        await chip("Client strategy deep dive").getByTestId("dense-start").waitFor();
        await expect(panel.getByTestId("tcp-complete").isDisabled()).resolves.toBe(true);
        await chip("Client strategy deep dive").getByTestId("dense-start").click();
        await panel.getByTestId("tcp-complete").click();
        await yesStarted(page);
        await expect(chip("Client strategy deep dive").getByTestId("dense-done").getAttribute("aria-pressed")).resolves.toBe("true");

        // History opens the time dashboard.
        await panel.getByTestId("tcp-history").click();
        await page.getByTestId("tc-dash").waitFor();
        await page.keyboard.press("Escape");
        for (const b of ["tl-add-plan", "tl-add-break", "tl-add-focus", "tcp-complete", "tcp-pause"]) expect((await page.getByTestId(b).boundingBox())!.height).toBeGreaterThanOrEqual(44);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    });
  });
}
