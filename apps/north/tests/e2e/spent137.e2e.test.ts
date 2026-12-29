import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

/**
 * Slice 137 (owner bug 2026-12-29): Today at a glance said "$39.65 over $130.00" with no way to see what the money went on,
 * and the Money left tile's "$39.65 over" did not fit. Tapping Spent today lists each cost (time, what, plan and window or
 * "Not in a window", amount) with the totals; the tile is titled "Over limit" and its amount always fits.
 */
const SHOTS = process.env.NORTH_SHOTS;
const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };
const tile = (page: Page) => page.getByTestId("glance-row").getByTestId("glance-money");
const tileText = async (page: Page) => [await tile(page).getByTestId("glance-money-big").innerText(), await tile(page).getByTestId("glance-money-small").innerText()];
const fits = (page: Page) => tile(page).getByTestId("glance-money-big").evaluate((e) => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= e.parentElement!.getBoundingClientRect().right);

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: I tap Spent today and see each cost, where it came from and when, and the over-limit tile fits", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      try {
        await page.clock.install({ time: new Date("2027-03-03T15:10:00") });
        await page.goto(baseURL() + "/?layout=r1");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
        await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
        await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });

        // A window from 15:00 with the plan Quantum: coffee spent, a snack still to pay.
        await page.getByTestId("start-window").click();
        const st = page.getByTestId("start-sheet");
        await st.getByTestId("start-time").fill("15:00");
        await st.getByRole("button", { name: "1 h", exact: true }).click();
        await st.getByTestId("start-go").click();
        const f = page.getByRole("form", { name: "Add a plan" });
        await (await mid(f.getByLabel("New plan"))).fill("Quantum");
        await f.getByRole("button", { name: "Add", exact: true }).click();
        const win = await page.locator('[data-testid="window-row"]').first().getAttribute("data-title");
        const row = page.getByTestId("win-plan").filter({ has: page.locator(".win-plan-main", { hasText: "Quantum" }) });
        const addCost = async (what: string, amount: string, status: "spent" | "planned") => {
          const q = page.getByTestId("costs-quick");
          if (!(await q.isVisible())) await (await mid(row.getByTestId("row-cost"))).click();
          await q.getByTestId(status === "spent" ? "cost-spent" : "cost-planned").click();
          await q.getByTestId("cost-what").fill(what);
          await q.getByTestId("cost-amount").fill(amount);
          await q.getByTestId("cost-save").click();
        };
        await addCost("Coffee", "5.25", "spent");
        await addCost("Snack", "4", "planned");
        if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
        await page.evaluate(() => window.scrollTo(0, 0));

        // A $60 limit, then the $69 mobile data bill outside any window.
        await tile(page).click();
        const sheet = page.getByRole("dialog", { name: "Today at a glance" });
        const sum = sheet.getByTestId("day-summary");
        await sum.getByTestId("budget-limit-open").click();
        const lim = page.getByRole("dialog", { name: "Daily spending limit" });
        await lim.getByTestId("budget-limit-amount").fill("60");
        await lim.getByTestId("budget-limit-save").click();
        await lim.waitFor({ state: "hidden" });
        const spend = async (what: string, amount: string) => {
          await sum.getByTestId("sum-add-expense").click();
          const d = page.getByRole("dialog", { name: "Add an expense today" });
          await d.getByTestId("expense-text").fill(what);
          await d.getByTestId("expense-amount").fill(amount);
          await d.getByTestId("expense-save").click();
          await d.waitFor({ state: "hidden" });
        };
        await spend("Mobile data", "69");
        await expect(sum.getByTestId("sum-left").innerText()).resolves.toMatch(/\$14\.25 over \$60\.00/);

        // Tap Spent today: every cost, earliest first, with its plan and window, then what is still planned, then the sum.
        await sum.getByTestId("sum-spent-open").click();
        const spent = page.getByRole("dialog", { name: "Spent today" });
        const lines = spent.getByTestId("spent-list").getByTestId("spent-line");
        await expect(lines.count()).resolves.toBe(2);
        await expect(lines.nth(0).innerText()).resolves.toMatch(new RegExp(`^15:10\\s+Coffee\\s+Quantum · in ${win}\\s+\\$5\\.25$`));
        await expect(lines.nth(1).innerText()).resolves.toMatch(/^15:10\s+Mobile data\s+Not in a window\s+\$69\.00$/);
        await expect(spent.getByTestId("spent-planned").innerText()).resolves.toMatch(new RegExp(`Snack\\s+Quantum · in ${win}\\s+\\$4\\.00`));
        await expect(spent.getByTestId("spent-sum").innerText()).resolves.toMatch(/Spent\s+\$74\.25\s+Limit\s+\$60\.00\s+Over by\s+\$14\.25/);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/spent137-sheet-${device}.png` });
        await page.keyboard.press("Escape");
        await spent.waitFor({ state: "hidden" });
        await page.keyboard.press("Escape");
        await sheet.waitFor({ state: "hidden" });

        // The tile: titled Over limit, the amount in red, and it fits.
        await expect(tileText(page)).resolves.toEqual(["$14.25", "of $60 limit"]);
        await expect(tile(page).innerText()).resolves.toMatch(/^Over limit/);
        await expect(fits(page)).resolves.toBe(true);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/spent137-row-${device}.png` });
        // Far over: whole dollars, rounded up, still inside the tile, even on a 320 px phone.
        await tile(page).click();
        await sheet.waitFor();
        await spend("Flight change", "1200");
        await page.keyboard.press("Escape");
        await sheet.waitFor({ state: "hidden" });
        await expect(tileText(page)).resolves.toEqual(["$1,215", "of $60 limit"]);
        await expect(fits(page)).resolves.toBe(true);
        if (phone) { await page.setViewportSize({ width: 320, height: 700 }); await expect(fits(page)).resolves.toBe(true); }
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    });
  });
}
