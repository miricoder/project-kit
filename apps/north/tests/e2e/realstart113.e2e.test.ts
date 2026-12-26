import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Owner 2026-12-26: work began at the window's start but ▶ was pressed an hour later, so the app counted
 * only the minutes after ▶. Synthetic demo workspace, clock fixed at 2027-03-03.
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
    it("Scenario: I forgot to press play, set the real start, and fix a session later", async () => {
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
      await f.getByLabel("New plan").fill("Quantum review");
      await f.getByRole("button", { name: "Add", exact: true }).click();
      // I start working at 09:10 but only press ▶ at 10:15.
      await at(page, "10:15");
      const row = () => page.getByTestId("win-plan").filter({ hasText: "Quantum review" });
      await row().getByTestId("row-clock-in").click();
      await page.getByTestId("fix-start").click();
      const sheet = page.getByRole("dialog", { name: "When did you start?" });
      await expect(sheet.getByTestId("start-pick").allInnerTexts()).resolves.toEqual(["When the window started, 09:10", "15 min ago, 10:00", "30 min ago, 09:45", "60 min ago, 09:15"]);
      // A time in the future is refused, with the reason.
      await sheet.getByTestId("session-in").fill("11:00");
      await sheet.getByTestId("session-save").click();
      await expect(sheet.getByTestId("session-error").innerText()).resolves.toMatch(/can't be in the future/);
      await sheet.getByTestId("start-pick").first().click();
      await expect(sheet.count()).resolves.toBe(0);
      await expect(page.getByTestId("windows-msg").innerText()).resolves.toMatch(/Quantum review: started at 09:10\. 1 h 5 min worked in all\./);
      await expect(row().innerText()).resolves.toMatch(/● in 09:10/);
      // I stop at 10:35, then see I really stopped at 10:30 and fix it in the work log.
      await at(page, "10:35");
      await row().getByTestId("row-stop").click();
      if (await page.getByRole("dialog").count()) await page.getByTestId("stop-later").click();
      await row().locator(".win-plan-main").click();
      const log = page.getByTestId("work-log");
      await expect(log.innerText()).resolves.toMatch(/09:10–10:35 · 1 h 25 min · edited/);
      await log.getByTestId("work-session-edit").click();
      await log.getByTestId("session-out").fill("10:30");
      await log.getByTestId("session-save").click();
      await expect.poll(() => log.innerText()).toMatch(/09:10–10:30 · 1 h 20 min · edited/);
      await expect(log.innerText()).resolves.toMatch(/Work log · 1 h 20 min worked/);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/realstart113-${device}.png` });
      expect(pageErrors(page)).toEqual([]);
      await ctx.close();
    });
  });
}
