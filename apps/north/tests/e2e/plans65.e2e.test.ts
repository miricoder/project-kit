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
const title = (page: Page) => page.getByTestId("level-title").innerText();
const day = (scope: Locator, n: number) => scope.getByTestId("strip-day").filter({ hasText: new RegExp(`^${n}$`) });

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`Pick days from the calendar (slice 65) · ${dev}`, () => {
    it("Scenario: Move between years, months and weeks", async () => {
      const { page, errors, close } = await onDevice(phone);
      await top(page);
      await page.getByTestId("crumb-year").click();
      await page.getByTestId("level-year").waitFor();
      expect(await title(page)).toBe("2027");
      await expect(page.getByTestId("level-today").count()).resolves.toBe(0);
      await page.getByTestId("level-next").click();
      await page.getByTestId("level-next").click();
      await expect.poll(() => title(page)).toBe("2029");
      await expect(page.getByTestId("level-when").innerText()).resolves.toBe("starts in 670 days");
      await page.getByTestId("level-today").click();
      await expect.poll(() => title(page)).toBe("2027");
      await page.getByTestId("level-prev").click();
      await expect.poll(() => title(page)).toBe("2026");
      await expect(page.getByTestId("level-when").innerText()).resolves.toBe("ended");
      await page.getByTestId("level-next").click();
      await page.getByTestId("level-next").click();
      await page.getByTestId("level-next").click();
      await expect.poll(() => title(page)).toBe("2029");
      await shot(page, `p65-year-${dev}`);
      await (await mid(page.getByTestId("strip-month").filter({ hasText: "Mar" }))).click();
      await page.getByTestId("level-month").waitFor();
      expect(await title(page)).toBe("March 2029");
      await top(page);
      await page.getByTestId("level-prev").click();
      await expect.poll(() => title(page)).toBe("February 2029");
      await page.getByTestId("level-next").click();
      await page.getByTestId("level-next").click();
      await expect.poll(() => title(page)).toBe("April 2029");
      // December rolls over into the next January.
      for (let k = 0; k < 9; k++) await page.getByTestId("level-next").click();
      await expect.poll(() => title(page)).toBe("January 2030");
      await page.getByTestId("level-today").click();
      await expect.poll(() => title(page)).toBe("March 2027");
      // A week moves a week at a time.
      await (await mid(page.getByTestId("strip-week").first())).click();
      await page.getByTestId("level-week").waitFor();
      await top(page);
      expect(await title(page)).toBe("Week 9 · Mar 1 – Mar 7");
      await page.getByTestId("level-next").click();
      await expect.poll(() => title(page)).toBe("Week 10 · Mar 8 – Mar 14");
      await page.getByTestId("level-prev").click();
      await page.getByTestId("level-prev").click();
      await expect.poll(() => title(page)).toBe("Week 8 · Feb 22 – Feb 28");
      await page.getByTestId("level-today").click();
      await expect.poll(() => title(page)).toBe("Week 9 · Mar 1 – Mar 7");
      // A plain tap still opens the day.
      await (await mid(page.getByTestId("strip-day").filter({ hasText: "Fri" }))).click();
      await expect.poll(() => page.getByTestId("level-week").count()).toBe(0);
      await expect(page.getByTestId("windows-date").innerText()).resolves.toContain("Mar 5");
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Make a window by tapping its first and last day", async () => {
      const { page, errors, close } = await onDevice(phone);
      await top(page);
      await page.getByTestId("crumb-month").click();
      const month = page.getByTestId("level-month");
      await month.waitFor();
      expect(await title(page)).toBe("March 2027");
      await (await mid(month.getByTestId("level-add-window"))).click();
      await expect(month.getByTestId("pick-hint").innerText()).resolves.toContain("Tap the first day, then the last.");
      await expect(month.getByTestId("pick-range").innerText()).resolves.toBe("Nothing picked yet");
      await expect(month.getByTestId("pick-make").isDisabled()).resolves.toBe(true);
      // A week number picks the whole week; Clear starts again.
      await (await mid(month.getByTestId("strip-week").nth(1))).click();
      await expect(month.getByTestId("pick-range").innerText()).resolves.toBe("Mon, Mar 8 – Sun, Mar 14 · 7 days");
      await month.getByTestId("pick-clear").click();
      await expect(month.getByTestId("pick-range").innerText()).resolves.toBe("Nothing picked yet");
      // The first and last day, in either order.
      await (await mid(day(month, 15))).click();
      await expect(month.getByTestId("pick-range").innerText()).resolves.toBe("Mon, Mar 15 · 1 day");
      await day(month, 10).click();
      await expect(month.getByTestId("pick-range").innerText()).resolves.toBe("Wed, Mar 10 – Mon, Mar 15 · 6 days");
      await expect(day(month, 12).getAttribute("aria-pressed")).resolves.toBe("true");
      await expect(day(month, 16).getAttribute("aria-pressed")).resolves.toBe("false");
      await shot(page, `p65-pick-${dev}`);
      await month.getByTestId("pick-make").click();
      const sheet = page.getByTestId("span-sheet");
      await sheet.waitFor();
      await expect(sheet.getByTestId("span-from").inputValue()).resolves.toBe("2027-03-10");
      await expect(sheet.getByTestId("span-to").inputValue()).resolves.toBe("2027-03-15");
      await expect(sheet.getByTestId("span-sum").innerText()).resolves.toBe("6 days · Mar 10 – Mar 15");
      await sheet.getByTestId("span-title").fill("Hyrox Glasgow");
      await shot(page, `p65-sheet-${dev}`);
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      await (await mid(sheet.getByTestId("span-save"))).click();
      await expect.poll(() => page.getByTestId("span-sheet").count()).toBe(0);
      // Slice 66: it opens as its page; a task on the 12th, and times 09:00–18:00 under Edit.
      const wp = page.getByTestId("window-page");
      await wp.waitFor();
      const d12 = wp.locator('[data-day="2027-03-12"]');
      await (await mid(d12.getByTestId("day-add-task"))).click();
      await d12.getByTestId("day-task-text").fill("Race 10:00");
      await d12.getByTestId("day-add-save").click();
      await expect(d12.innerText()).resolves.toContain("Race 10:00");
      await (await mid(wp.getByTestId("wp-edit"))).click();
      const ws = page.getByTestId("window-sheet");
      await ws.getByTestId("window-start").fill("09:00");
      await ws.getByTestId("window-end").fill("18:00");
      await (await mid(ws.getByRole("button", { name: "Save", exact: true }))).click();
      await expect.poll(() => page.getByTestId("window-sheet").count()).toBe(0);
      await top(page);
      await expect(month.getByTestId("level-msg").innerText()).resolves.toContain("Hyrox Glasgow");
      // Its days are underlined, the days around it are not, and it is listed.
      for (let n = 10; n <= 15; n++) await expect(day(month, n).getAttribute("class")).resolves.toContain("trip");
      await expect(day(month, 9).getAttribute("class")).resolves.not.toContain("trip");
      await expect(day(month, 16).getAttribute("class")).resolves.not.toContain("trip");
      await expect(month.getByTestId("span-row").filter({ hasText: "Hyrox Glasgow" }).innerText()).resolves.toContain("Mar 10 – Mar 15");
      await shot(page, `p65-month-${dev}`);
      // The year shows it on March.
      await page.getByTestId("crumb-year").click();
      await page.getByTestId("level-year").waitFor();
      await expect(page.getByTestId("strip-month").filter({ hasText: "Mar" }).getByTestId("tile-trip").innerText()).resolves.toBe("Hyrox Glasgow");
      await expect(page.getByTestId("tile-trip").count()).resolves.toBe(1);
      // Friday the 12th is day 3 of 6, and its task is on that day.
      await page.goBack();
      await page.getByTestId("level-month").waitFor();
      await (await mid(day(page.getByTestId("level-month"), 12))).click();
      await expect.poll(() => page.getByTestId("level-month").count()).toBe(0);
      const banner = page.getByTestId("span-banner");
      await expect(banner.innerText()).resolves.toContain("Day 3 of 6");
      await expect(banner.innerText()).resolves.toContain("Mar 10 09:00 – Mar 15 18:00");
      await expect(banner.innerText()).resolves.toContain("0 of 1 plan done");
      await banner.click();
      await expect(page.getByTestId("window-page").locator('[data-day="2027-03-12"]').innerText()).resolves.toContain("Race 10:00");
      await shot(page, `p65-day-${dev}`);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Open the calendar from Windows or Plan ahead", async () => {
      const { page, errors, close } = await onDevice(phone);
      await top(page);
      // From Windows: a Calendar button next to Plan ahead, with Week, Month and Year tabs.
      await page.getByTestId("calendar-open").click();
      await page.getByTestId("level-month").waitFor();
      expect(await title(page)).toBe("March 2027");
      await page.getByTestId("level-tab-year").click();
      await page.getByTestId("level-year").waitFor();
      expect(await title(page)).toBe("2027");
      await page.getByTestId("level-tab-week").click();
      await page.getByTestId("level-week").waitFor();
      await page.getByTestId("level-tab-month").click();
      await page.getByTestId("level-month").waitFor();
      await page.getByTestId("crumb-day").click();
      await page.getByTestId("view-windows").waitFor();
      // From Plan ahead: the Calendar opens ready to pick, and a range crosses months.
      await top(page);
      await page.getByTestId("plan-ahead-open").click();
      await page.getByTestId("ahead-calendar").click();
      const month = page.getByTestId("level-month");
      await month.waitFor();
      await expect(month.getByTestId("pick-hint").isVisible()).resolves.toBe(true);
      await shot(page, `p65-calendar-${dev}`);
      await (await mid(day(month, 30))).click();
      await top(page);
      await page.getByTestId("level-next").click();
      await expect.poll(() => title(page)).toBe("April 2027");
      await (await mid(day(month, 2))).click();
      await expect(month.getByTestId("pick-range").innerText()).resolves.toBe("Tue, Mar 30 – Fri, Apr 2 · 4 days");
      // In the Year, months across a new year.
      await top(page);
      await page.getByTestId("level-tab-year").click();
      const year = page.getByTestId("level-year");
      await year.waitFor();
      await (await mid(year.getByTestId("level-add-window"))).click();
      await (await mid(year.getByTestId("strip-month").filter({ hasText: "Nov" }))).click();
      await top(page);
      await page.getByTestId("level-next").click();
      await expect.poll(() => title(page)).toBe("2028");
      await (await mid(year.getByTestId("strip-month").filter({ hasText: "Feb" }))).click();
      await expect(year.getByTestId("pick-range").innerText()).resolves.toBe("Mon, Nov 1, 2027 – Tue, Feb 29, 2028 · 121 days");
      await year.getByTestId("pick-make").click();
      const sheet = page.getByTestId("span-sheet");
      await expect(sheet.getByTestId("span-from").inputValue()).resolves.toBe("2027-11-01");
      await expect(sheet.getByTestId("span-to").inputValue()).resolves.toBe("2028-02-29");
      await expect(sheet.getByTestId("span-sum").innerText()).resolves.toBe("121 days · Nov 1 2027 – Feb 29 2028");
      await sheet.getByTestId("span-title").fill("Winter training block");
      await (await mid(sheet.getByTestId("span-save"))).click();
      await expect(page.getByTestId("window-page").getByTestId("window-day").count()).resolves.toBe(14);   // a long window lists 14 days from its first day, plus busy days
      await expect(page.getByTestId("wp-all-days").innerText()).resolves.toBe("Show all 121 days");
      await page.keyboard.press("Escape");
      await expect(year.getByTestId("level-msg").innerText()).resolves.toBe("Winter training block made · Nov 1, 2027 – Feb 29, 2028 · 0 plans");
      await expect(year.getByTestId("strip-month").filter({ hasText: "Jan" }).getByTestId("tile-trip").innerText()).resolves.toBe("Winter training block");
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors).toEqual([]);
      await close();
    });
  });
}
