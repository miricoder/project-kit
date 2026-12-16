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

  });
}
