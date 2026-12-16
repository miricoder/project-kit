import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };

/** Phone- or desktop-sized demo workspace on Plan → Windows at Wednesday 3 March 2027, 15:10. */
async function onDevice(phone: boolean) {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.clock.install({ time: new Date("2027-03-03T15:10:00") });
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  await (phone ? page.locator(".bottomnav").getByRole("link", { name: "Plan" }) : page.getByRole("link", { name: "Plan", exact: true }).first()).click();
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
  await page.getByTestId("view-windows").waitFor();
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
  return { page, errors, close: () => ctx.close() };
}
const top = (page: Page) => page.evaluate(() => window.scrollTo(0, 0));
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const openNew = async (page: Page) => { await top(page); await page.getByTestId("plan-ahead-open").click(); await page.getByTestId("ahead-calendar").click(); const nw = page.getByTestId("new-window"); await nw.waitFor(); return nw; };
const dayBtn = (nw: Locator, n: number) => nw.getByTestId("nw-day").filter({ hasText: new RegExp(`^${n}$`) });

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`New window: year and month, start day, how long (slice 67) · ${dev}`, () => {
    it("Scenario: Pick the year and month, the start day and how long", async () => {
      const { page, errors, close } = await onDevice(phone);
      const nw = await openNew(page);
      // Years and all twelve months as lists.
      await expect(nw.getByTestId("nw-year").allInnerTexts()).resolves.toEqual(["2026", "2027", "2028"]);
      await expect(nw.getByTestId("nw-year").filter({ hasText: "2027" }).getAttribute("aria-pressed")).resolves.toBe("true");
      await expect(nw.getByTestId("nw-month").count()).resolves.toBe(12);
      await shot(page, `p67-months-${dev}`);
      await nw.getByTestId("nw-year-next").click();
      await nw.getByTestId("nw-year").filter({ hasText: "2029" }).click();
      await expect(nw.getByTestId("nw-year").allInnerTexts()).resolves.toEqual(["2028", "2029", "2030"]);
      await nw.getByTestId("nw-month").filter({ hasText: "November" }).click();
      await expect(nw.getByTestId("nw-month-title").innerText()).resolves.toBe("November 2029");
      await expect(nw.getByTestId("nw-next").isDisabled()).resolves.toBe(true);
      await dayBtn(nw, 1).click();
      await expect(nw.getByTestId("nw-next").innerText()).resolves.toBe("Starts Thu, Nov 1 · Next");
      await nw.getByTestId("nw-next").click();
      await nw.getByTestId("nw-unit-months").click();
      for (let k = 0; k < 3; k++) await nw.getByTestId("nw-plus").click();
      await expect(nw.getByTestId("nw-sum").innerText()).resolves.toMatch(/^Thu, Nov 1, 2029 → Thu, Feb 28, 2030\s*4 months · 120 days$/);
      // Back to 2027, March, the 10th, 2 weeks.
      await nw.getByRole("button", { name: "2029 · November" }).click();
      await nw.getByTestId("nw-year").filter({ hasText: "2028" }).click();
      await nw.getByTestId("nw-year").filter({ hasText: "2027" }).click();
      await nw.getByTestId("nw-month").filter({ hasText: "March" }).click();
      await dayBtn(nw, 10).click();
      await nw.getByTestId("nw-next").click();
      await nw.getByTestId("nw-unit-weeks").click();
      await nw.getByTestId("nw-plus").click();
      await expect(nw.getByTestId("nw-sum").innerText()).resolves.toMatch(/^Wed, Mar 10 → Tue, Mar 23\s*2 weeks · 14 days$/);
      await nw.getByTestId("nw-name").fill("Race block");
      await shot(page, `p67-length-${dev}`);
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      await (await mid(nw.getByTestId("nw-create"))).click();
      const wp = page.getByTestId("window-page");
      await expect(wp.getByTestId("window-day").count()).resolves.toBe(14);
      await expect(wp.getByTestId("wp-range").innerText()).resolves.toBe("Mar 10 – Mar 23 · 14 days · in 7 days");
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("windows-msg").innerText()).resolves.toBe("Race block made · Mar 10 – Mar 23");
      // March now counts it.
      const again = await openNew(page);
      await expect(again.getByTestId("nw-month").filter({ hasText: "March" }).innerText()).resolves.toMatch(/March\s*1 window/);
      await again.getByTestId("nw-month").filter({ hasText: "March" }).click();
      await expect(dayBtn(again, 12).getAttribute("class")).resolves.toContain("trip");
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: A window of hours", async () => {
      const { page, errors, close } = await onDevice(phone);
      const nw = await openNew(page);
      await nw.getByTestId("nw-month").filter({ hasText: "March" }).click();
      await dayBtn(nw, 10).click();
      await nw.getByTestId("nw-next").click();
      await nw.getByTestId("nw-unit-hours").click();
      await nw.getByTestId("nw-time").fill("09:00");
      await nw.getByTestId("nw-count").fill("30");
      await expect(nw.getByTestId("nw-sum").innerText()).resolves.toMatch(/^Wed, Mar 10 09:00 → Thu, Mar 11 15:00\s*30 hours$/);
      await expect(nw.getByTestId("nw-where").count()).resolves.toBe(1);
      await nw.getByTestId("nw-count").fill("3");
      await expect(nw.getByTestId("nw-sum").innerText()).resolves.toMatch(/^Wed, Mar 10 · 09:00 → 12:00\s*3 hours · a window on that day$/);
      await expect(nw.getByTestId("nw-where").count()).resolves.toBe(0);
      await nw.getByTestId("nw-name").fill("Race recon");
      await shot(page, `p67-hours-${dev}`);
      await (await mid(nw.getByTestId("nw-create"))).click();
      // A window on that day, opened in its sheet.
      await page.getByTestId("window-sheet").waitFor();
      await page.keyboard.press("Escape");
      await expect.poll(() => page.getByTestId("windows-date").innerText()).toMatch(/Wed Mar 10/);
      const row = page.getByTestId("window-row").filter({ hasText: "Race recon" });
      await expect(row.innerText()).resolves.toMatch(/09:00/);
      await expect(row.innerText()).resolves.toMatch(/12:00/);
      expect(errors).toEqual([]);
      await close();
    });
  });
}
