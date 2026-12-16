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
const day = (scope: Locator, n: number) => scope.getByTestId("strip-day").filter({ hasText: new RegExp(`^${n}$`) });

/** Plan → Windows → Calendar → tap the 10th and the 15th → Create window, with a name, where and a budget. */
async function makeWindow(page: Page) {
  await top(page);
  await page.getByTestId("calendar-open").click();
  const month = page.getByTestId("level-month");
  await month.waitFor();
  await expect(month.getByTestId("pick-hint").innerText()).resolves.toBe("Tap the first day, then the last.");
  await (await mid(day(month, 10))).click();
  await day(month, 15).click();
  await expect(month.getByTestId("pick-range").innerText()).resolves.toBe("Wed, Mar 10 – Mon, Mar 15 · 6 days");
  await month.getByTestId("pick-make").click();
  const sheet = page.getByTestId("span-sheet");
  await sheet.getByTestId("span-title").fill("Hyrox Glasgow");
  await sheet.getByTestId("span-where").fill("Glasgow, United Kingdom");
  await sheet.getByTestId("span-budget-on").check();
  await (await mid(sheet.getByTestId("span-save"))).click();
  const wp = page.getByTestId("window-page");
  await wp.waitFor();
  return wp;
}
const addOn = async (wp: Locator, dayIso: string, what: "task" | "cost", text: string, amount?: string, kind?: string) => {
  const d = dayIso ? wp.locator(`[data-day="${dayIso}"]`) : wp.getByTestId("window-whole");
  await (await mid(d.getByTestId(what === "task" ? "day-add-task" : "day-add-cost"))).click();
  await d.getByTestId(what === "task" ? "day-task-text" : "day-cost-text").fill(text);
  if (amount) await d.getByTestId("day-cost-amount").fill(amount);
  if (kind) await d.getByTestId("day-cost-kind").selectOption(kind);
  await d.getByTestId("day-add-save").click();
  return d;
};

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`A window's days with tasks and budget (slice 66) · ${dev}`, () => {
    it("Scenario: Create a window from the calendar and plan each day", async () => {
      const { page, errors, close } = await onDevice(phone);
      const wp = await makeWindow(page);
      await expect(wp.getByTestId("wp-range").innerText()).resolves.toBe("Mar 10 – Mar 15 · 6 days · in 7 days · Glasgow, United Kingdom");
      await expect(wp.getByTestId("window-day").count()).resolves.toBe(6);
      await expect(wp.getByTestId("window-day").first().innerText()).resolves.toContain("Wed, Mar 10");
      await expect(wp.getByTestId("wp-tasks").innerText()).resolves.toBe("0 / 0");
      await expect(wp.getByTestId("wp-budget").innerText()).resolves.toBe("$0");
      const d12 = await addOn(wp, "2027-03-12", "task", "Race 10:00");
      await expect(d12.getByRole("checkbox", { name: "Race 10:00 done" }).isVisible()).resolves.toBe(true);
      await d12.getByTestId("day-add-cost").click();
      await d12.getByTestId("day-cost-text").fill("Hotel night");
      await d12.getByTestId("day-add-save").click();
      await expect(d12.getByRole("alert").innerText()).resolves.toBe("Type an amount above 0.");
      await d12.getByTestId("day-cost-amount").fill("180");
      await d12.getByTestId("day-cost-kind").selectOption("stay");
      await d12.getByTestId("day-add-save").click();
      await expect(d12.getByTestId("day-cost").innerText()).resolves.toMatch(/Hotel night\s*· Stay\s*\$180/);
      await expect(wp.getByTestId("wp-tasks").innerText()).resolves.toBe("0 / 1");
      await expect(wp.getByTestId("wp-budget").innerText()).resolves.toBe("$180");
      await expect(d12.locator(".wp-day-head").innerText()).resolves.toMatch(/Fri, Mar 12\s*0 \/ 1 · \$180/);
      await shot(page, `p66-page-${dev}`);
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Each day of the window keeps its own tasks and costs", async () => {
      const { page, errors, close } = await onDevice(phone);
      const wp = await makeWindow(page);
      const d12 = await addOn(wp, "2027-03-12", "task", "Race 10:00");
      await addOn(wp, "2027-03-12", "cost", "Hotel night", "180", "stay");
      await addOn(wp, "", "cost", "Race ticket", "190", "event");
      await expect(wp.getByTestId("window-whole").innerText()).resolves.toMatch(/Whole window\s*for no one day · \$190/);
      await expect(wp.getByTestId("wp-budget").innerText()).resolves.toBe("$370");
      await d12.getByRole("checkbox", { name: "Race 10:00 done" }).check();
      await expect(wp.getByTestId("wp-tasks").innerText()).resolves.toBe("1 / 1");
      await page.keyboard.press("Escape");
      await expect.poll(() => page.getByTestId("window-page").count()).toBe(0);
      // Open the 12th from its day banner: the same page, the 12th marked today-less but with its own things.
      await page.keyboard.press("Escape").catch(() => {});
      await page.getByTestId("crumb-day").click();
      await top(page);
      for (let k = 0; k < 9; k++) await page.getByRole("button", { name: "Next day" }).click();
      await expect.poll(() => page.getByTestId("windows-date").innerText()).toMatch(/Fri Mar 12/);
      await page.getByTestId("span-banners").getByTestId("span-banner").click();
      const again = page.getByTestId("window-page");
      const a12 = again.locator('[data-day="2027-03-12"]');
      await expect(a12.locator(".wp-day-head").innerText()).resolves.toMatch(/1 \/ 1 · \$180/);
      await expect(again.locator('[data-day="2027-03-11"] .wp-day-head').innerText()).resolves.toBe("Thu, Mar 11");
      await (await mid(a12.getByRole("button", { name: "Remove Hotel night" }))).click();
      await expect(again.getByTestId("wp-budget").innerText()).resolves.toBe("$190");
      await expect(again.getByTestId("window-whole").innerText()).resolves.toContain("Race ticket");
      await expect(again.getByTestId("window-day").count()).resolves.toBe(6);
      await shot(page, `p66-again-${dev}`);
      expect(errors).toEqual([]);
      await close();
    });
  });
}
