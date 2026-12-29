import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

/**
 * Slice 138 (owner, 2026-12-29, "Make a list, Purchase option"): a plan can be a store run. Its items are things to buy,
 * each with its price; a priced item counts in today's spending (planned until ticked bought, then spent) and is listed
 * under Spent today with 🛒.
 */
const SHOTS = process.env.NORTH_SHOTS;
const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };
const price = (q: Locator, what: string, amount: string) => q.getByRole("textbox", { name: `Price of ${what}` }).fill(amount).then(() => q.getByRole("textbox", { name: `Price of ${what}` }).press("Enter"));

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: I make a store run list with prices, tick what I bought, and see it under Spent today", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      try {
        await page.clock.install({ time: new Date("2027-03-03T15:10:00") });
        await page.goto(baseURL() + "/");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
        await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
        await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });
        await (phone ? page.locator(".bottomnav").getByRole("link", { name: "Plan" }) : page.getByRole("link", { name: "Plan", exact: true }).first()).click();
        await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
        await page.getByTestId("view-windows").waitFor();
        if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");

        // A window from 15:00 with the plan "Store run".
        await page.getByTestId("start-window").click();
        const st = page.getByTestId("start-sheet");
        await st.getByTestId("start-time").fill("15:00");
        await st.getByRole("button", { name: "1 h", exact: true }).click();
        await st.getByTestId("start-go").click();
        const f = page.getByRole("form", { name: "Add a plan" });
        await (await mid(f.getByLabel("New plan"))).fill("Store run");
        await f.getByRole("button", { name: "Add", exact: true }).click();
        await page.evaluate(() => window.scrollTo(0, 0));

        // In the plan: switch on Store run, list three things, price two.
        await (await mid(page.getByTestId("win-plan").locator(".win-plan-main", { hasText: "Store run" }))).click();
        const sh = page.getByTestId("sheet-actions");
        await sh.getByTestId("store-run-toggle").click();
        await expect(sh.getByTestId("store-run-toggle").getAttribute("aria-pressed")).resolves.toBe("true");
        await sh.getByTestId("action-add-text").fill("Dish soap\nGlass wipes\nParchment paper");
        await sh.getByTestId("action-add").click();
        await price(sh, "Dish soap", "4.99");
        await price(sh, "Glass wipes", "3.50");
        await expect(sh.getByTestId("store-run-sum").innerText()).resolves.toBe("0 of 3 bought · To buy $8.49 · Total $8.49 · 1 with no price");
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/storerun138-sheet-${device}.png` });
        await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();

        // The plan row shows 🛒 and what is left to buy; the day counts the prices as planned.
        const chip = page.getByTestId("win-plan").filter({ has: page.locator(".win-plan-main", { hasText: "Store run" }) }).getByTestId("row-actions");
        await expect(chip.innerText()).resolves.toBe("🛒 3");
        const sum = page.getByTestId("day-summary");
        await expect(sum.getByTestId("sum-spent").innerText()).resolves.toBe("$0.00");
        await expect(sum.getByTestId("sum-planned").innerText()).resolves.toMatch(/\$8\.49 planned/);

        // At the store: tick Dish soap bought, then price the parchment paper after paying.
        await (await mid(chip)).click();
        const q = page.getByTestId("actions-quick");
        await q.getByRole("checkbox", { name: "Dish soap bought" }).check();
        await price(q, "Parchment paper", "6.25");
        await q.getByRole("checkbox", { name: "Parchment paper bought" }).check();
        await expect(q.getByTestId("store-run-sum").innerText()).resolves.toBe("Plan · 2 of 3 bought · Paid $11.24 · To buy $3.50 · Total $14.74");
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/storerun138-quick-${device}.png` });
        if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
        await page.keyboard.press("Escape");
        await expect(chip.innerText()).resolves.toBe("🛒 1");
        await expect(sum.getByTestId("sum-spent").innerText()).resolves.toBe("$11.24");
        await expect(sum.getByTestId("sum-planned").innerText()).resolves.toMatch(/\$3\.50 planned/);

        // Spent today lists each bought thing with 🛒, its plan and window; what is left is still planned.
        await sum.getByTestId("sum-spent-open").click();
        const spent = page.getByRole("dialog", { name: "Spent today" });
        const lines = spent.getByTestId("spent-list").getByTestId("spent-line");
        await expect(lines.allInnerTexts()).resolves.toEqual([
          expect.stringMatching(/^15:10\s+Dish soap\s+🛒 Store run · in .+\s+\$4\.99$/),
          expect.stringMatching(/^15:10\s+Parchment paper\s+🛒 Store run · in .+\s+\$6\.25$/)]);
        await expect(spent.getByTestId("spent-planned").innerText()).resolves.toMatch(/Glass wipes\s+🛒 Store run · in .+\s+\$3\.50/);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/storerun138-spent-${device}.png` });
        await page.keyboard.press("Escape");

        // Unticking puts it back to planned, with its price kept.
        await (await mid(chip)).click();
        await q.getByRole("checkbox", { name: "Dish soap bought" }).uncheck();
        await expect(q.getByRole("textbox", { name: "Price of Dish soap" }).inputValue()).resolves.toBe("4.99");
        await page.keyboard.press("Escape");
        await expect(sum.getByTestId("sum-spent").innerText()).resolves.toBe("$6.25");
        // With lunch outside any window, Spent today breaks the day down by kind: Shopping apart from Food.
        await sum.getByTestId("sum-add-expense").click();
        const d = page.getByRole("dialog", { name: "Add an expense today" });
        await d.getByTestId("expense-text").fill("Lunch");
        await d.getByTestId("expense-amount").fill("5");
        await d.getByTestId("expense-save").click();
        await d.waitFor({ state: "hidden" });
        await sum.getByTestId("sum-spent-open").click();
        await expect(spent.getByTestId("spent-kinds").innerText()).resolves.toMatch(/^Shopping\s+\$6\.25\s+Food\s+\$5\.00$/);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/storerun138-kinds-${device}.png` });
        await page.keyboard.press("Escape");
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    });
  });
}
