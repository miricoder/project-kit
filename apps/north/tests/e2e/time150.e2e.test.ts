import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, yesStarted } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 150 (PBI 55, FEAT-PLAN-002 time as currency): each plan carries a kind of time and a multiplier, its row
 * shows money · time · kind, the window adds up effective hours, a mini bar on Today shows free time left, its
 * worth and productivity, and the time dashboard shows spent vs budget, the week, 30 days ahead, return and sinks.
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
    it("Scenario: I see money and time on every plan, the free time left and what my time is worth · Scenario: Today shows planned time used and the hours not planned yet, with no dollars", async () => {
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
        await expect(dash.getByTestId("tc-rate").innerText().then(flat)).resolves.toBe("Your productive hour $50.00 /h set by you");
        await expect(dash.getByTestId("tc-spent").innerText().then(flat)).resolves.toContain("1.4 focus h · worth $70");
        await dash.getByTestId("tc-span-day").click();
        await expect(dash.getByTestId("tc-kind-deep").innerText().then(flat)).resolves.toBe("Deep work 1h / 2h");
        await dash.getByTestId("tc-kind-deep").click();
        await expect(dash.getByTestId("tc-drill").innerText()).resolves.toContain("Write the quarterly report");
        // Worth $700 for 1.4 EH at $50: a return of 10×.
        await expect(dash.getByTestId("tc-roi-card").filter({ hasText: "Write the quarterly report" }).innerText().then(flat)).resolves.toMatch(/Time invested 1h Output value \$700 ROI 10× High return/);
        await dash.getByTestId("tc-heat").waitFor();
        await dash.getByTestId("tc-ahead").waitFor();
        if (SHOTS) { await dash.getByTestId("tc-wealth").scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/time150-dash-${device}.png` }); await dash.getByTestId("tc-heat").scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/time150-dash2-${device}.png` }); }
        await page.keyboard.press("Escape");
        await expect(win.getByTestId("win-ledger").innerText()).resolves.toBe("1h worked · 1.4 focus h · $70 of time");
        await expect(bar.getByTestId("tc-used").innerText().then(flat)).resolves.toMatch(/^⌛ (\d+h( \d\dm)?|\d+m) \/ (\d+h( \d\dm)?|\d+m) planned time used · \d+%( \(over plan\))?$/);
        expect(flat(await bar.innerText())).not.toContain("$");
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/time150-today-${device}.png` });
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    });
  });
}
