import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Owner 2026-12-27: worked an hour, then pressed ▶ and ✓ in the same minute; the work log said 22:11–22:11 · 0 min.
 * Completing with under 2 minutes logged now asks when the work began. Synthetic demo workspace, clock fixed at 2027-03-03.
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
    it("Scenario: I press play and complete in the same minute, and the app asks when I really started", async () => {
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
      for (const t of ["Quantum review", "Tidy notes"]) { await f.getByLabel("New plan").fill(t); await f.getByRole("button", { name: "Add", exact: true }).click(); }
      const row = (t: string) => page.getByTestId("win-plan").filter({ hasText: t });
      // I work from 21:00 without pressing ▶, then press ▶ and ✓ at 22:11.
      await at(page, "22:11");
      await row("Quantum review").getByTestId("row-clock-in").click();
      await row("Quantum review").getByTestId("row-complete").click();
      const sheet = page.getByRole("dialog", { name: "When did you start?" });
      await expect(sheet.getByTestId("start-done-note").innerText()).resolves.toMatch(/completed it at 22:11, but only 0 min were logged/);
      await expect(sheet.getByTestId("start-pick").allInnerTexts()).resolves.toEqual(["When the window started, 21:00", "15 min ago, 21:56", "30 min ago, 21:41", "60 min ago, 21:11"]);
      await sheet.getByTestId("start-pick").first().click();
      await expect(sheet.count()).resolves.toBe(0);
      await expect(page.getByTestId("windows-msg").innerText()).resolves.toMatch(/Quantum review: session set to 21:00–22:11\. 1 h 11 min worked in all\./);
      await row("Quantum review").locator(".win-plan-main").click();
      const log = page.getByTestId("work-log");
      await expect(log.innerText()).resolves.toMatch(/21:00–22:11 · 1 h 11 min · edited/);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/realstart115-${device}.png` });
      await page.keyboard.press("Escape");
      // If it really took no time, "Keep 0 min" leaves it as it is.
      await row("Tidy notes").getByTestId("row-clock-in").click();
      await row("Tidy notes").getByTestId("row-complete").click();
      await sheet.getByTestId("start-keep").click();
      await expect(sheet.count()).resolves.toBe(0);
      // Real time logged with ▶ is not questioned.
      await f.getByLabel("New plan").fill("Read paper"); await f.getByRole("button", { name: "Add", exact: true }).click();
      await row("Read paper").getByTestId("row-clock-in").click();
      await at(page, "22:30");
      await row("Read paper").getByTestId("row-complete").click();
      await expect(sheet.count()).resolves.toBe(0);
      expect(pageErrors(page)).toEqual([]);
      await ctx.close();
    });
  });
}
