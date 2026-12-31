import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Owner 2026-12-27 (slice 117): every ✓ and ⏸ confirms when the work started, with one tap if it is right. Synthetic demo workspace, clock fixed at 2027-03-03.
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
    it("Scenario: With real time logged, completing still asks and one tap confirms the start", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e))); (page as Page & { errors: string[] }).errors = errors;
      await page.clock.setFixedTime(new Date(`${TODAY}T21:00:00`));
      await page.goto(baseURL() + "/");
      await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
      await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
      await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
      await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
      await openPlan(page);
      await page.getByTestId("start-window").click();
      await page.getByTestId("start-go").click();
      const f = page.getByRole("form", { name: "Add a plan" });
            const row = (t: string) => page.getByTestId("win-plan").filter({ hasText: t });
      const sheet = page.getByRole("dialog", { name: /^When did you start/ });
      await at(page, "22:11");
      // Slice 117: with real time logged, ✓ still asks, and one tap confirms the start.
      await f.getByLabel("New plan").fill("Read paper"); await f.getByRole("button", { name: "Add", exact: true }).click();
      await row("Read paper").getByTestId("row-clock-in").click();
      await at(page, "22:30");
      await row("Read paper").getByTestId("row-complete").click();
      await expect(sheet.getByTestId("start-done-note").innerText()).resolves.toBe("You completed it at 22:30 after 19 min. Did you work on it 22:11–22:30?");
      await expect(sheet.getByTestId("start-keep").innerText()).resolves.toBe("Yes, 22:11–22:30");
      await sheet.getByTestId("start-keep").click();
      await expect(sheet.count()).resolves.toBe(0);
      await expect(page.getByTestId("windows-msg").innerText()).resolves.toMatch(/Read paper complete at 22:30/);
      expect(pageErrors(page)).toEqual([]);
      await ctx.close();
    });
  });
}
