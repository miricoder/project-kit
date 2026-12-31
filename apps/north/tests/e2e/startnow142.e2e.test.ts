import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Owner 2026-12-31 (slice 142): a plan planned for a later day has ▶ too. It asks first, then moves
 * the plan to today (into the window running now) and clocks in. Synthetic demo only.
 */
const nav = (page: Page) => page.locator('nav[aria-label="Primary"]:visible');
const openPlan = async (page: Page) => {
  await nav(page).getByRole("link", { name: "Plan" }).click();
  const tab = page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" });
  if ((await tab.getAttribute("aria-pressed")) !== "true") await tab.click();
  await page.getByTestId("view-windows").waitFor();
};
const at = async (page: Page, stamp: string) => {
  await page.clock.setFixedTime(new Date(`${stamp}:00`));
  await nav(page).getByRole("link", { name: "Compass" }).click();
  await openPlan(page);
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
};

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: A plan planned for tomorrow starts now, moving to today first", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e))); (page as Page & { errors: string[] }).errors = errors;
      await page.clock.setFixedTime(new Date("2027-03-03T21:00:00"));
      await page.goto(baseURL() + "/");
      await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
      await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
      await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
      await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
      await openPlan(page);
      // A window running now (21:00) today.
      await page.getByTestId("start-window").click();
      await page.getByTestId("start-go").click();
      const row = (t: string) => page.getByTestId("win-plan").filter({ hasText: t });
      // Tomorrow: a window from an empty slot, with a plan in it.
      await page.getByRole("button", { name: "Next day" }).click();
      await expect.poll(() => page.getByTestId("windows-date").innerText()).toMatch(/Thu Mar 4/);
      await page.getByRole("button", { name: /^Set a window 09:/ }).first().click();
      await page.getByRole("dialog").waitFor(); await page.keyboard.press("Escape");
      await page.getByRole("button", { name: /^Add a plan to / }).first().click();
      const f = page.getByRole("form", { name: "Add a plan" });
      await f.getByLabel("New plan").fill("Draft the talk"); await f.getByRole("button", { name: "Add", exact: true }).click();
      await expect(row("Draft the talk").getByTestId("row-clock-in").count()).resolves.toBe(0);
      await expect(row("Draft the talk").getByTestId("row-add-time").count()).resolves.toBe(0);
      await at(page, "2027-03-03T21:05");
      await page.getByRole("button", { name: "Next day" }).click();
      await row("Draft the talk").getByTestId("row-start-now").click();
      const sheet = page.getByRole("dialog", { name: "Start now?" });
      await expect(sheet.getByTestId("startnow-note").innerText()).resolves.toMatch(/^Draft the talk is planned for Thu, Mar 4\. Starting now moves it to today, into .+ \(21:00–.+\), and the clock starts at 21:05\.$/);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/142-${device}-startnow.png` });
      // Cancel leaves it where it was.
      await sheet.getByRole("button", { name: "Cancel" }).click();
      await expect(row("Draft the talk").count()).resolves.toBe(1);
      await row("Draft the talk").getByTestId("row-start-now").click();
      await sheet.getByTestId("startnow-go").click();
      await expect(sheet.count()).resolves.toBe(0);
      await expect(page.getByTestId("windows-msg").innerText()).resolves.toMatch(/^Draft the talk moved to today and clocked in at 21:05 · in .+\.$/);
      await expect.poll(() => page.getByTestId("windows-date").innerText()).toMatch(/Wed Mar 3/);
      await expect(row("Draft the talk").getByTestId("row-stop").count()).resolves.toBe(1);
      await expect(row("Draft the talk").locator(".pmeta").innerText()).resolves.toMatch(/● in 21:05/);
      // Tomorrow no longer lists it.
      await page.getByRole("button", { name: "Next day" }).click();
      await expect.poll(() => row("Draft the talk").count()).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect(pageErrors(page)).toEqual([]);
      await ctx.close();
    });
  });
}
