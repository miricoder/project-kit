import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, yesStarted } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 158 (FEAT-PLAN-002 Figure 3): the time-as-currency dashboard as designed: four KPI tiles (time wealth balance with
 * its dollar value, hourly rate, time spent today with its share of the day, a productivity gauge), time spent vs budgeted
 * as bars per kind, the weekly heatmap with a key, a 30-day availability forecast, and recent plans as ROI cards.
 * Synthetic demo only, 3 Mar 2027.
 */
const nav = (page: Page) => page.locator('nav[aria-label="Primary"]:visible');
const flat = (t: string) => t.replace(/\s+/g, " ").trim();
const mode = async (page: Page) => {
  await nav(page).getByRole("link", { name: "Plan" }).click();
  const tab = page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" });
  if ((await tab.getAttribute("aria-pressed")) !== "true") await tab.click();
  await page.getByTestId("view-windows").waitFor();
};
const at = async (page: Page, hhmm: string) => {
  await page.clock.setFixedTime(new Date(`2027-03-03T${hhmm}:00`));
  await nav(page).getByRole("link", { name: "Compass" }).click();
  await mode(page);
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
};

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: The time dashboard shows balance, rate, time spent and a productivity gauge, with spent vs budget, heatmap, forecast and ROI cards · Scenario: Time as currency is told in plain words, never mistaken for money to spend", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      try {
        await page.clock.setFixedTime(new Date("2027-03-03T09:00:00"));
        await page.goto(baseURL() + "/");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
        await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
        await mode(page);
        await page.getByTestId("start-window").click();
        await page.getByLabel("Or minutes").fill("120");
        await page.getByTestId("start-go").click();
        const f = page.getByRole("form", { name: "Add a plan" });
        await f.getByLabel("New plan").fill("Write the quarterly report"); await f.getByRole("button", { name: "Add", exact: true }).click();
        const row = () => page.getByTestId("win-plan").filter({ hasText: "Write the quarterly report" });

        // The mini bar on Today: planned time used, time not planned yet, productivity (no dollars).
        const bar = page.getByTestId("tc-bar");
        await expect(bar.getByTestId("tc-left").innerText().then(flat)).resolves.toMatch(/^⏱ (\d+h( \d\dm)?|\d+m) not planned yet$/);
        // Slice 160: no dollars on the bar: planned time used against planned, and time not planned yet.
        await expect(bar.getByTestId("tc-used").innerText().then(flat)).resolves.toMatch(/^⌛ (\d+h( \d\dm)?|\d+m) \/ (\d+h( \d\dm)?|\d+m) planned time used · \d+%( \(over plan\))?$/);
        expect(await bar.getAttribute("aria-label")).not.toContain("$");
        await expect(bar.getByTestId("tc-score").innerText().then(flat)).resolves.toMatch(/productivity( · no work yet)?$/);

        // The plan: a kind of time and a multiplier. Out of range is refused.
        await row().locator(".win-plan-main").click();
        const sheet = page.getByRole("dialog", { name: "Plan" });
        await sheet.getByTestId("sheet-time-kind").selectOption("deep");
        await sheet.getByTestId("sheet-time-mult").fill("3");
        await expect(sheet.getByTestId("sheet-time-line").innerText()).resolves.toBe("The multiplier is from 0.5× to 1.5×.");
        await expect(sheet.getByRole("button", { name: "Save", exact: true }).isDisabled()).resolves.toBe(true);
        await sheet.getByTestId("sheet-time-mult").fill("1.4");
        await sheet.getByTestId("sheet-time-worth").fill("700");
        if (SHOTS) await sheet.screenshot({ path: `${SHOTS}/time150-sheet-${device}.png` });
        await sheet.getByRole("button", { name: "Save", exact: true }).click();
        await expect(row().getByTestId("plan-ledger").innerText()).resolves.toMatch(/Deep 1\.4×$/);

        // An hour of deep work at 1.4×: 1.4 effective hours.
        await row().getByTestId("row-clock-in").click();
        await at(page, "10:00");
        await row().getByTestId("row-stop").click();
        await yesStarted(page);
        await page.getByTestId("stop-note").getByTestId("stop-later").click();
        await expect(row().getByTestId("plan-ledger").innerText()).resolves.toBe("1h · Deep 1.4×");
        const win = page.locator("li.window-row").filter({ has: row() });
        await expect(win.getByTestId("win-ledger").innerText()).resolves.toMatch(/^1h worked · 1\.4 focus h/);

        // The dashboard: set my productive hour to $50.
        await bar.click();
        const dash = page.getByTestId("tc-dash");
        await dash.getByTestId("tc-edit").click();
        await dash.getByTestId("tc-rate-input").fill("50");
        await dash.getByTestId("tc-save").click();
        // The story in words first, with how it is worked out (owner 2027-01-01: EH was hard to read).
        await expect(dash.getByTestId("tc-story").innerText().then(flat)).resolves.toMatch(/^You planned (\d+h( \d\dm)?|\d+m) today and have used 1h of it \(\d+%\)\. (\d+h( \d\dm)?|\d+m) of your day is not planned yet\. Dollar figures below are what your time is worth at your hour, not money in your account\./);
        await dash.getByTestId("tc-how").locator("summary").click();
        expect(flat(await dash.getByTestId("tc-how").innerText())).toContain("Deep 1.4×");
        expect(flat(await dash.innerText())).not.toMatch(/\bEH\b/);
        // KPI tiles.
        await expect(dash.getByTestId("tc-wealth").innerText().then(flat)).resolves.toMatch(/^Free time ahead · today \+ 30 days \d+h ≈ \$[\d,]+ of your time /);
        await expect(dash.getByTestId("tc-rate").innerText().then(flat)).resolves.toBe("Your productive hour $50.00 /h set by you");
        await expect(dash.getByTestId("tc-spent").innerText().then(flat)).resolves.toMatch(/^Worked today 1h of \d+h( \d\dm)? awake · \d+% 1\.4 focus h · worth \$70$/);
        await expect(dash.getByTestId("tc-prod").getByRole("img").getAttribute("aria-label")).resolves.toMatch(/^Productivity \d+ of 100$/);
        // Spent vs budgeted: one column per kind, a bar for each.
        await dash.getByTestId("tc-span-day").click();
        await expect(dash.locator(".tc-vcol").count()).resolves.toBe(6);
        await expect(dash.getByTestId("tc-kind-deep").innerText().then(flat)).resolves.toBe("Deep work 1h / 2h");
        const h = await dash.getByTestId("tc-kind-deep").locator(".tc-vused").evaluate((e) => e.getBoundingClientRect().height);
        expect(h).toBeGreaterThan(10);
        // Heatmap with day names and a key, the forecast with its daily figure.
        await expect(dash.getByTestId("tc-heat").locator("thead th").allTextContents()).resolves.toEqual(["Kind", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
        await dash.locator(".tc-heat-key").waitFor();
        await expect(dash.getByTestId("tc-proj").innerText().then(flat)).resolves.toMatch(/^Projected available (\d+h( \d\dm)?|\d+m) free a day$/);
        await dash.getByTestId("tc-ahead").waitFor();
        // Recent plans as ROI cards.
        await expect(dash.getByTestId("tc-roi-card").filter({ hasText: "Write the quarterly report" }).innerText().then(flat)).resolves.toBe("Write the quarterly report Time invested 1h Output value $700 ROI 10× High return");
        // Wide on a computer: tiles in one row, charts two by two.
        if (!phone) {
          const tops = await dash.locator(".tc-tile").evaluateAll((es) => es.map((e) => Math.round(e.getBoundingClientRect().top)));
          expect(new Set(tops).size).toBe(1);
          const secs = await dash.locator(".tc-grid > .tc-sec").evaluateAll((es) => es.map((e) => Math.round(e.getBoundingClientRect().top)));
          expect(secs[0]).toBe(secs[1]);
        }
        if (SHOTS) { await dash.getByTestId("tc-wealth").scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/dash158-${device}.png` }); await dash.getByTestId("tc-roi").scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/dash158b-${device}.png` }); }
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    });
  });
}
