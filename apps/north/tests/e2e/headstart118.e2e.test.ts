import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors, yesStarted } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Owner 2026-12-27 (slice 118, PBI 34): a window "230" runs 11:30–14:30; "North App Enhancements" is planned 11:09–11:40 and started at 11:09. It is a head start, not a warning. Synthetic demo workspace, clock fixed at 2027-03-03.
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
    it("Scenario: A plan started before its window shows as a head start, not outside the window", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e))); (page as Page & { errors: string[] }).errors = errors;
      await page.clock.setFixedTime(new Date(`${TODAY}T10:00:00`));
      await page.goto(baseURL() + "/");
      await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
      await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
      await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
      await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
      await openPlan(page);
      // The window 230 runs 11:30–14:30.
      await page.getByTestId("start-window").click();
      const st = page.getByTestId("start-sheet");
      await st.getByTestId("start-time").fill("11:30");
      await st.getByLabel("Or minutes").fill("180");
      await st.getByTestId("start-title").fill("230");
      await st.getByTestId("start-go").click();
      const win = () => page.locator('[data-testid="window-row"][data-title="230"]');
      await win().getByRole("button", { name: "Add a plan to 230" }).click();
      const f = page.getByRole("form", { name: "Add a plan" });
      await f.getByLabel("New plan").fill("North App Enhancements 11:09-11:40");
      await f.getByRole("button", { name: "Add", exact: true }).click();
      const row = () => win().getByTestId("win-plan").filter({ hasText: "North App Enhancements" });
      // Before: a planned head start, and no ⚠.
      await expect(row().getByTestId("plan-headstart").innerText()).resolves.toBe("Planned to start early, 11:09 (21 min head start)");
      await expect(row().getByTestId("plan-outside").count()).resolves.toBe(0);
      await expect(win().getByTestId("headstart-band").count()).resolves.toBe(0);   // planned only: no band yet
      await expect(win().getByTestId("win-load").innerText()).resolves.not.toMatch(/outside/);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/headstart118-planned-${device}.png` });
      // I start at 11:09 and finish at 11:40: the head start is real worked time.
      await at(page, "11:09");
      await row().getByTestId("row-clock-in").click();
      await at(page, "11:40");
      await row().getByTestId("row-complete").click();
      await yesStarted(page);
      await expect(win().getByTestId("headstart-band").innerText()).resolves.toBe("Head start · 11:09–11:30 · for 230");
      await expect(row().getByTestId("plan-headstart").count()).resolves.toBe(0);
      await expect(row().getByTestId("plan-outside").count()).resolves.toBe(0);
      if (SHOTS) await win().screenshot({ path: `${SHOTS}/headstart118-${device}.png` });
      expect(pageErrors(page)).toEqual([]);
      await ctx.close();
    });
  });
}
