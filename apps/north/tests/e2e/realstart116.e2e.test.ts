import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Owner 2026-12-27: WoD morning planned 09:00–10:30; ▶ then ⏸ at 10:39 logged 10:39–10:39 · 0 min.
 * Stopping with under 2 minutes logged now asks when the work began, with the planned start first. Synthetic demo workspace, clock fixed at 2027-03-03.
 */
const TODAY = "2027-03-03";
const nav = (page: Page) => page.locator('nav[aria-label="Primary"]:visible');
const openPlan = async (page: Page) => {
  await nav(page).getByRole("link", { name: "Plan" }).click();
  const tab = page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" });
  if ((await tab.getAttribute("aria-pressed")) !== "true") await tab.click();
  await page.getByTestId("view-windows").waitFor();
};
const at = async (page: Page, t: string) => {
  await page.clock.setFixedTime(new Date(`${TODAY}T${t}:00`));
  await nav(page).getByRole("link", { name: "Compass" }).click();
  await openPlan(page);
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
};

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: I press play and stop in the same minute, and set the start to the planned start", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e))); (page as Page & { errors: string[] }).errors = errors;
      await page.clock.setFixedTime(new Date(`${TODAY}T08:30:00`));
      await page.goto(baseURL() + "/");
      await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
      await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
      await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
      await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
      await openPlan(page);
      await page.getByTestId("start-window").click();
      await page.getByTestId("start-go").click();
      const f = page.getByRole("form", { name: "Add a plan" });
      await f.getByLabel("New plan").fill("WoD morning 09:00-10:30");
      await f.getByRole("button", { name: "Add", exact: true }).click();
      const row = () => page.getByTestId("win-plan").filter({ hasText: "WoD morning" });
      // I start the workout at 09:00 but only press ▶, then ⏸, at 10:39.
      await at(page, "10:39");
      await row().getByTestId("row-clock-in").click();
      await row().getByTestId("row-stop").click();
      const sheet = page.getByRole("dialog", { name: "When did you start?" });
      await expect(sheet.getByTestId("start-done-note").innerText()).resolves.toMatch(/stopped it at 10:39, but only 0 min were logged/);
      await expect(sheet.getByTestId("start-pick").allInnerTexts()).resolves.toEqual(["Planned start, 09:00", "When the window started, 08:30", "15 min ago, 10:24", "30 min ago, 10:09", "60 min ago, 09:39"]);
      await sheet.getByTestId("start-pick").first().click();
      await expect(sheet.count()).resolves.toBe(0);
      await expect(page.getByTestId("windows-msg").innerText()).resolves.toMatch(/WoD morning: session set to 09:00–10:39\. 1 h 39 min worked in all\./);
      // Slice 117: the stop note follows the start question.
      await page.getByTestId("stop-note").getByTestId("stop-later").click();
      await expect(row().innerText()).resolves.toMatch(/worked 09:00–10:39 · 1 h 39 min/);
      await row().locator(".win-plan-main").click();
      await expect(page.getByTestId("work-log").innerText()).resolves.toMatch(/09:00–10:39 · 1 h 39 min · edited/);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/realstart116-${device}.png` });
      expect(pageErrors(page)).toEqual([]);
      await ctx.close();
    });
  });
}
