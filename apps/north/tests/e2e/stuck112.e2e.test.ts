import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors, yesStarted } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Owner bug 2026-12-25: a plan carried 4× was in a window and being worked on, yet "How I did" still said
 * "Needs a decision · Give it a window". Synthetic demo workspace, clock fixed at 2027-03-03.
 */
const TODAY = "2027-03-03";
const nav = (page: Page) => page.locator('nav[aria-label="Primary"]:visible');
const openPlan = async (page: Page) => {
  await nav(page).getByRole("link", { name: "Plan" }).click();
  const tab = page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" });
  if ((await tab.getAttribute("aria-pressed")) !== "true") await tab.click();
  await page.getByTestId("view-windows").waitFor();
};

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: A carried plan I clock in to in its window no longer needs a decision", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e))); (page as Page & { errors: string[] }).errors = errors;
      await page.clock.setFixedTime(new Date(`${TODAY}T09:10:00`));
      await page.goto(baseURL() + "/");
      await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
      await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
      await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
      await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
      await openPlan(page);
      await page.getByTestId("start-window").click();
      await page.getByTestId("start-go").click();
      const f = page.getByRole("form", { name: "Add a plan" });
      await f.getByLabel("New plan").fill("Export project photos 09:12-09:20");
      await f.getByRole("button", { name: "Add", exact: true }).click();
      // Let it roll over three windows, as in slice 43's test.
      for (const t of ["09:25", "11:31", "13:31", "15:31"]) {
        await page.clock.setFixedTime(new Date(`${TODAY}T${t}:00`));
        await nav(page).getByRole("link", { name: "Compass" }).click();
        await openPlan(page);
        await page.waitForTimeout(300);
        if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
        if (await page.getByTestId("windows-ended").count()) {
          await page.getByTestId("windows-ended").getByRole("button", { name: /^Close out/ }).click();
          await page.getByTestId("closeout").getByTestId("closeout-save").click();
          await nav(page).getByRole("link", { name: "Compass" }).click();
          await openPlan(page);
        }
      }
      // Rolled there on its own: still a decision to make.
      await expect(page.getByTestId("analysis-stuck").innerText()).resolves.toMatch(/Export project photos — carried 3×/);
      // I clock in to it in the window it is in: that is my decision.
      const row = page.getByTestId("win-plan").filter({ hasText: "Export project photos" });
      await row.getByTestId("row-clock-in").click();
      await expect.poll(() => page.getByTestId("analysis-stuck").count()).toBe(0);
      // Owner's real order (reopened): set a later window, stop the plan, let its window end; it stays put while
      // clocked in, so clock out after the end. It rolls into the later window, carried once more, and still
      // doesn't need a decision: I worked on it today.
      await page.getByRole("button", { name: "Set a window 19:30 to 21:30" }).click();
      if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
      await page.clock.setFixedTime(new Date(`${TODAY}T17:40:00`));
      await nav(page).getByRole("link", { name: "Compass" }).click();
      await openPlan(page);
      if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
      await page.getByTestId("win-plan").filter({ hasText: "Export project photos" }).getByTestId("row-stop").click();
      await yesStarted(page);
      if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
      await nav(page).getByRole("link", { name: "Compass" }).click();
      await openPlan(page);
      if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
      await expect.poll(() => page.getByTestId("win-plan").filter({ hasText: "Export project photos" }).innerText()).toMatch(/rolled 4×/);
      await expect(page.getByTestId("analysis-stuck").count()).resolves.toBe(0);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/stuck112-${device}.png` });
      expect(pageErrors(page)).toEqual([]);
      await ctx.close();
    });
  });
}
