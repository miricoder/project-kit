import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Owner 2026-12-30 (slice 141): ⏸ and ✓ ask when the work started AND ended (PBI 47), and a plan
 * on a day that is not today, where ▶ can't clock in, gets ⏱ Add time (PBI 48). Synthetic demo only.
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
    it("Scenario: Completing asks when it started and ended; a past day's plan gets Add time", async () => {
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
      await page.getByTestId("start-window").click();
      await page.getByTestId("start-go").click();
      const f = page.getByRole("form", { name: "Add a plan" });
      const row = (t: string) => page.getByTestId("win-plan").filter({ hasText: t });
      await at(page, "2027-03-03T21:05");
      await f.getByLabel("New plan").fill("Read paper"); await f.getByRole("button", { name: "Add", exact: true }).click();
      await f.getByLabel("New plan").fill("Write notes"); await f.getByRole("button", { name: "Add", exact: true }).click();

      // PBI 47: ▶ at 21:10, ✓ pressed at 22:40, but the work really ended at 22:15.
      await at(page, "2027-03-03T21:10");
      await row("Read paper").getByTestId("row-clock-in").click();
      await at(page, "2027-03-03T22:40");
      await row("Read paper").getByTestId("row-complete").click();
      const sheet = page.getByRole("dialog", { name: "When did you start and end?" });
      await expect(sheet.getByTestId("start-done-note").innerText()).resolves.toBe("You completed it at 22:40 after 1 h 30 min. Did you work on it 21:10–22:40?");
      await expect(sheet.getByTestId("start-keep").innerText()).resolves.toBe("Yes, 21:10–22:40");
      await expect(sheet.getByTestId("session-in").inputValue()).resolves.toBe("21:10");
      await expect(sheet.getByTestId("session-out").inputValue()).resolves.toBe("22:40");
      await sheet.getByTestId("session-out").fill("23:00");
      await sheet.getByTestId("session-save").click();
      await expect(sheet.getByTestId("session-error").innerText()).resolves.toMatch(/end can't be in the future/);
      await sheet.getByTestId("session-out").fill("22:15");
      await expect(sheet.getByTestId("session-worked").innerText()).resolves.toBe("1 h 5 min worked");
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/141-${device}-end.png` });
      await sheet.getByTestId("session-save").click();
      await expect(sheet.count()).resolves.toBe(0);
      await expect(page.getByTestId("windows-msg").innerText()).resolves.toMatch(/Read paper: session set to 21:10–22:15\. 1 h 5 min worked in all\./);
      await expect(row("Read paper").locator(".pmeta").innerText()).resolves.toMatch(/worked 21:10–22:15 · 1 h 5 min/);

      // PBI 48: next morning, yesterday's plan not started has no ▶ but has ⏱ Add time.
      await at(page, "2027-03-04T08:06");
      await page.getByRole("button", { name: "Previous day" }).click();
      if (await row("Write notes").count() === 0) await page.getByTestId("plans-toggle").first().click();
      await expect(row("Write notes").getByTestId("row-clock-in").count()).resolves.toBe(0);
      await row("Write notes").getByTestId("row-add-time").click();
      const add = page.getByRole("dialog", { name: "Add time" });
      await expect(add.getByTestId("addtime-note").innerText()).resolves.toBe("When did you work on Write notes on Mar 3?");
      await add.getByTestId("addtime-in").fill("21:30");
      await add.getByTestId("addtime-out").fill("21:00");
      await expect(add.getByTestId("addtime-worked").innerText()).resolves.toBe("Ended must be after Started");
      await add.getByTestId("addtime-out").fill("22:00");
      await expect(add.getByTestId("addtime-worked").innerText()).resolves.toBe("30 min worked");
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/141-${device}-addtime.png` });
      await add.getByTestId("addtime-save").click();
      await expect(add.count()).resolves.toBe(0);
      await expect(page.getByTestId("windows-msg").innerText()).resolves.toMatch(/Write notes: 21:30–22:00 added\. 30 min worked in all\./);
      await expect(row("Write notes").locator(".pmeta").innerText()).resolves.toMatch(/worked 21:30–22:00 · 30 min/);
      // A second entry can't overlap the first.
      await row("Write notes").getByTestId("row-add-time").click();
      await add.getByTestId("addtime-in").fill("21:45"); await add.getByTestId("addtime-out").fill("22:10");
      await add.getByTestId("addtime-save").click();
      await expect(add.getByTestId("addtime-error").innerText()).resolves.toMatch(/overlaps a session already logged \(21:30–22:00\)/);
      await page.keyboard.press("Escape");
      // Today has ▶ as before, and no Add time.
      await page.getByRole("button", { name: "Next day" }).click();
      await expect(page.getByTestId("row-add-time").count()).resolves.toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect(pageErrors(page)).toEqual([]);
      await ctx.close();
    });
  });
}
