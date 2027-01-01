import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, yesStarted } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Owner 2026-12-28 (slice 125, PBI 6, design A approved): one row of 4 tiles at the top of Today, Time left · Money left ·
 * 1% today · Next, in place of "Goals today" and "Today at a glance". Time left and Money left open Today at a glance with
 * every figure and button; 1% today opens each goal with ▶ Do it now and Plan it. Synthetic demo, clock fixed: Monday 1 March 2027.
 */
const navOf = (page: Page, phone: boolean) => page.getByTestId(phone ? "bar-r1" : "nav-r1");
const tab = (page: Page, phone: boolean, name: string) => navOf(page, phone).getByRole("link", { name, exact: true }).click();
const at = async (page: Page, phone: boolean, stamp: string) => {
  await page.clock.setFixedTime(new Date(`${stamp}:00`));
  await tab(page, phone, "Goals"); await page.getByTestId("view-mygoals").waitFor();
  await tab(page, phone, "Today"); await page.getByTestId("view-windows").waitFor();
};
const tile = (page: Page, t: "time" | "money" | "one" | "next") => page.getByTestId("glance-row").getByTestId(`glance-${t}`);
const texts = async (page: Page, t: "time" | "money" | "one" | "next") => [await tile(page, t).getByTestId(`glance-${t}-big`).innerText(), await tile(page, t).getByTestId(`glance-${t}-small`).innerText()];

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: The glance row shows time left, money left, today's 1% and the next window, and each tile opens its details", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      try {
        await page.clock.setFixedTime(new Date("2027-03-01T08:00:00"));
        await page.goto(baseURL() + "/?layout=r1");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
        await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
        await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });
        const row = page.getByTestId("glance-row");
        await expect(row.getAttribute("role")).resolves.toBe("group");
        // An empty day: nothing planned, no limit (never $0), no goals, free until the day ends.
        // Slice 159: planned time left is "Plans left", so it is not confused with free time left.
        await expect(page.getByTestId("glance-time").locator(".glance-label").innerText()).resolves.toBe("Plans left");
        await expect(texts(page, "time")).resolves.toEqual(["0m", "nothing planned"]);
        await expect(texts(page, "money")).resolves.toEqual(["—", "Set a limit"]);
        await expect(texts(page, "one")).resolves.toEqual(["—", "Add a goal"]);
        await expect(texts(page, "next")).resolves.toEqual(["Free", "until 22:00"]);
        // "Goals today" and "Today at a glance" are no longer on the page itself.
        await expect(page.getByTestId("goal-strip").count()).resolves.toBe(0);
        await expect(page.getByTestId("day-summary").count()).resolves.toBe(0);

        // A goal, and a window set for this evening.
        await tab(page, phone, "Goals");
        await page.getByTestId("view-mygoals").getByTestId("goal-add").click();
        const f = page.getByTestId("effort-add");
        await f.getByLabel("Goal", { exact: true }).fill("Quantum Computing");
        await f.getByLabel("Finish by (optional)").fill("2027-06-27");
        await f.getByLabel("Target hours (optional)").fill("120");
        await f.getByRole("button", { name: "Add", exact: true }).click();
        await f.waitFor({ state: "detached" });
        await tab(page, phone, "Today"); await page.getByTestId("view-windows").waitFor();
        await page.getByRole("button", { name: /^Set a window 19:30/ }).click();
        await page.getByTestId("window-sheet").waitFor();
        await page.keyboard.press("Escape");
        const evening = await page.locator('[data-testid="window-row"]').first().getAttribute("data-title");
        await expect(texts(page, "next")).resolves.toEqual(["19:30", evening!]);
        await expect(texts(page, "one")).resolves.toEqual(["0/1", "1 h 12 min to go"]);

        // 11:30: 1% today opens each goal; ▶ Do it now starts it, the sheet closes and Undo shows under the row.
        await at(page, phone, "2027-03-01T11:30");
        await tile(page, "one").click();
        const goals = page.getByRole("dialog", { name: "1% today" });
        await goals.getByTestId("goal-manage").waitFor();
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/glance125-one-${device}.png` });
        await goals.getByTestId("goal-chip").filter({ hasText: "Quantum Computing" }).getByRole("button", { name: "Do it now: 1 h 12 min for Quantum Computing" }).click();
        await goals.waitFor({ state: "hidden" });
        await expect(page.getByTestId("goal-undo").innerText()).resolves.toMatch(/^Quantum Computing: a 1 h 12 min window started at 11:30/);
        await expect(texts(page, "time")).resolves.toEqual(["1h 12m", "of 1 h 12 min planned"]);
        // While a window runs, Next is the one after it.
        await expect(texts(page, "next")).resolves.toEqual(["19:30", evening!]);

        // Money left opens Today at a glance with every figure and button: set a $60 limit, spend $24.
        await tile(page, "money").click();
        const sheet = page.getByRole("dialog", { name: "Today at a glance" });
        const sum = sheet.getByTestId("day-summary");
        await sum.getByTestId("budget-limit-open").click();
        const lim = page.getByRole("dialog", { name: "Daily spending limit" });
        await lim.getByTestId("budget-limit-amount").fill("60");
        await lim.getByTestId("budget-scope-day").check();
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
        await spend("Lunch", "24");
        await expect(sum.getByTestId("sum-left").innerText()).resolves.toMatch(/\$36\.00 left of \$60\.00/);
        await expect(sum.getByTestId("sum-time").count()).resolves.toBe(1);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/glance125-sheet-${device}.png` });
        await page.keyboard.press("Escape");
        await sheet.waitFor({ state: "hidden" });
        await expect(texts(page, "money")).resolves.toEqual(["$36", "of $60 limit"]);
        await expect(tile(page, "money").getAttribute("class")).resolves.toMatch(/money-ok/);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/glance125-row-${device}.png` });

        // Time left opens the same sheet; over the limit the tile says how much, in red.
        await tile(page, "time").click();
        await sheet.waitFor();
        await spend("Taxi", "44");
        await page.keyboard.press("Escape");
        await sheet.waitFor({ state: "hidden" });
        await expect(texts(page, "money")).resolves.toEqual(["$8", "of $60 limit"]);
        await expect(tile(page, "money").getAttribute("class")).resolves.toMatch(/money-over/);

        // Next goes to that window. Plan ahead and Email windows sit below the windows.
        await tile(page, "next").click();
        await expect.poll(() => page.locator(`[data-testid="window-row"][data-title="${evening}"]`).evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })).toBe(true);
        const yAhead = (await page.getByTestId("plan-ahead-open").boundingBox())!.y;
        const yDay = (await page.getByTestId("windows-day").boundingBox())!.y;
        expect(yAhead).toBeGreaterThan(yDay);
        await expect(page.getByTestId("email-windows-open").count()).resolves.toBe(1);

        // 12:45: the goal's plan done: today's 1% met, all planned work done.
        await at(page, phone, "2027-03-01T12:45");
        await page.getByTestId("win-plan").filter({ hasText: "Quantum Computing" }).getByTestId("row-complete").click();
        await yesStarted(page);
        await expect.poll(() => texts(page, "one")).toEqual(["1/1", "met ✓"]);
        await expect(texts(page, "time")).resolves.toEqual(["0m", "all 1 h 12 min done"]);

        // Other days keep the layout they had: Goals today and Today at a glance on the page.
        await page.getByRole("button", { name: "Next day" }).click();
        await expect(page.getByTestId("glance-row").count()).resolves.toBe(0);
        await page.getByTestId("day-summary").waitFor();
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    });
  });
}
