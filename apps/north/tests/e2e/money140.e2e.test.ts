import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, newMoney, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 140 (PBI 44, owner 2026-12-30 "Build this design"): Money shows one span at a time (Today, This month,
 * This year) with the same blocks: spent, where it went (tap for lines), coming up, you have. Records sit behind
 * one button, and "Previous Money view" brings back the old page on this device. Synthetic demo, 3 Mar 2027.
 */
const navOf = (page: Page, phone: boolean) => page.getByTestId(phone ? "bar-r1" : "nav-r1");
const tab = (page: Page, phone: boolean, name: string) => navOf(page, phone).getByRole("link", { name, exact: true }).click();
const flat = (t: string) => t.replace(/\s+/g, " ").trim();

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: Money shows today, this month and this year with where it went", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      await newMoney(ctx);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      try {
        await page.clock.setFixedTime(new Date("2027-03-03T15:10:00"));
        await page.goto(baseURL() + "/?layout=r1");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
        await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
        await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });

        await tab(page, phone, "Money");
        const mv = page.getByTestId("money-view");
        await mv.waitFor();
        // The new view replaces the old page: no stack of old cards under it.
        await expect(page.getByTestId("money-calm").count()).resolves.toBe(0);
        await expect(page.getByTestId("hero-story").count()).resolves.toBe(0);
        await expect(page.getByTestId("mv-span-day").getAttribute("aria-pressed")).resolves.toBe("true");

        // GIVEN a $60 daily limit, set from the Money tab.
        await expect(page.getByTestId("mv-hero-note").innerText()).resolves.toContain("No daily limit set");
        await page.getByTestId("mv-limit").click();
        await page.getByTestId("budget-limit-amount").fill("60");
        await page.getByTestId("budget-limit-save").click();
        await expect(page.getByTestId("mv-msg").innerText()).resolves.toBe("Daily limit $60.00 from today on.");

        // WHEN two expenses are added today (Lunch $18.50, Taxi $50) and one still to pay (Dinner $20).
        for (const [text, amt, planned] of [["Lunch", "18.50", false], ["Taxi", "50", false], ["Dinner", "20", true]] as const) {
          await page.getByTestId("mv-add").click();
          await page.getByTestId("expense-text").fill(text);
          await page.getByTestId("expense-amount").fill(amt);
          if (planned) await page.getByTestId("expense-planned").check();
          await page.getByTestId("expense-save").click();
          await page.getByTestId("expense-save").waitFor({ state: "detached" });
        }

        // THEN Today shows $68.50 of $60, $8.50 over, and where it went by kind, largest first.
        await expect(page.getByTestId("mv-spent").innerText()).resolves.toBe("$68.50");
        await expect(flat(await page.getByTestId("mv-hero").innerText())).toContain("of $60 limit");
        await expect(page.getByTestId("mv-hero-note").innerText()).resolves.toContain("$8.50 over · tomorrow's limit stays $60");
        const kinds = page.getByTestId("mv-kind");
        await expect(kinds.count()).resolves.toBe(2);
        await expect(flat(await kinds.nth(0).innerText())).toMatch(/^Transport \$50\.00 Taxi 73%$/);
        await expect(flat(await kinds.nth(1).innerText())).toMatch(/^Food \$18\.50 Lunch 27%$/);
        await expect(page.getByTestId("mv-still").innerText()).resolves.toBe("Still planned today: $20.00 (Dinner)");
        // Tap a kind to see its lines; tap again to close.
        await kinds.nth(1).click();
        await expect(flat(await page.getByTestId("mv-lines").first().innerText())).toMatch(/^Lunch · Not in a window · \d{1,2}:\d\d( [AP]M)? \$18\.50$/);
        await kinds.nth(1).click();
        await expect(page.getByTestId("mv-lines").count()).resolves.toBe(0);
        // Coming up next 7 days, and what you have, with the formula.
        await expect(flat(await page.getByTestId("mv-coming").innerText())).toContain("Gym · Mar 5 $39");
        await expect(page.getByTestId("mv-cash").innerText()).resolves.toBe("$7,538");
        await expect(page.getByTestId("mv-owed").innerText()).resolves.toBe("$931");
        await expect(page.getByTestId("mv-formula").innerText()).resolves.toMatch(/^Free = checking and cash \$7,538 − bills and card payments due by/);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/money140-${device}-day.png`, fullPage: true });

        // This month: spent of expected, a day strip with today over the limit, and where it went.
        await page.getByTestId("mv-span-month").click();
        await expect(flat(await page.getByTestId("mv-hero").innerText())).toMatch(/^SPENT IN MARCH, DAY 3 OF 31 \$[\d,]+ of \$[\d,]+ expected/i);
        await expect(page.locator(".mv-days i").count()).resolves.toBe(31);
        await expect(page.locator(".mv-days i.over").count()).resolves.toBe(1);
        await expect(page.getByTestId("mv-days-note").innerText()).resolves.toBe("0 days within the daily limit · 1 over");
        await expect(flat(await kinds.nth(0).innerText())).toMatch(/^Rent & home \$1,850/);
        await expect(flat(await page.getByTestId("mv-coming").innerText())).toMatch(/^Still due in March .*Phone plan · Mar 18 \$45/);

        // This year: what you keep, 12 month bars, where it goes, big costs ahead.
        await page.getByTestId("mv-span-year").click();
        // Slice 144: the year starts at the first record (the demo's earliest transaction), as Your year does.
        await expect(flat(await page.getByTestId("mv-hero").innerText())).toMatch(/^2027 since Feb 1, your first record: WHAT YOU KEEP \$[\d,]+ about \$[\d,]+ a day/i);
        await expect(page.locator(".mv-months > span").count()).resolves.toBe(12);
        await expect(page.getByTestId("mv-where").getByRole("heading").innerText()).resolves.toBe("Where it goes this year");
        await expect(flat(await page.getByTestId("mv-coming").innerText())).toMatch(/^Big costs ahead: trips and events Synthport conference/);
        await expect(page.getByTestId("mv-have").innerText()).resolves.toContain("By Dec 31");
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/money140-${device}-year.png`, fullPage: true });
        // The span is remembered on this device.
        await page.reload();
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByRole("button", { name: /^unlock/i }).click();
        await page.getByTestId("view-windows").or(page.getByTestId("view-today")).first().waitFor({ timeout: 30_000 });
        await tab(page, phone, "Money");
        await mv.waitFor();
        await expect(page.getByTestId("mv-span-year").getAttribute("aria-pressed")).resolves.toBe("true");
        await page.getByTestId("mv-span-day").click();

        // Records: transactions, bills, accounts and import sit behind one button.
        await expect(page.getByTestId("money-hub").count()).resolves.toBe(0);
        await page.getByTestId("mv-records").click();
        await page.getByTestId("money-hub").waitFor();

        // Rollback: Previous Money view brings back the old page whole; Back returns. Nothing is lost.
        await page.getByTestId("mv-previous").click();
        await page.getByTestId("money-calm").waitFor();
        await expect(page.getByTestId("money-view").count()).resolves.toBe(0);
        await expect(page.getByTestId("hero-story").count()).resolves.toBe(1);
        await page.getByTestId("mv-new").click();
        await mv.waitFor();
        await expect(page.getByTestId("mv-spent").innerText()).resolves.toBe("$68.50");

        // No sideways scroll on this screen.
        const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(sideways).toBeLessThanOrEqual(1);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    });
  });
}
