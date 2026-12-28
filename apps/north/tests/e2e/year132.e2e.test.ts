import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 132 (PBI 39.2 and 39.3, deck slide 23, "Both: past solid, ahead faded"): Money shows last year and the
 * months ahead in one view; 2026 | Next 6 months | Both; tap a month for its bills, everyday, trips and income
 * (a sheet on a phone). Synthetic demo on 1 Apr 2027.
 */
const navOf = (page: Page, phone: boolean) => page.getByTestId(phone ? "bar-r1" : "nav-r1");
const tab = (page: Page, phone: boolean, name: string) => navOf(page, phone).getByRole("link", { name, exact: true }).click();
const flat = (t: string) => t.replace(/\s+/g, " ").trim();

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: See the past year solid and the months ahead faded, then open one month", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      try {
        await page.clock.setFixedTime(new Date("2027-04-01T08:00:00"));
        await page.goto(baseURL() + "/?layout=r1");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
        await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
        await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });

        await tab(page, phone, "Money");
        const year = page.getByTestId("your-year");
        await year.scrollIntoViewIfNeeded();
        await expect(year.getByRole("heading", { name: "Last year and the months ahead in one view" }).count()).resolves.toBe(1);
        const months = year.getByTestId("yr-month");
        await expect(months.count()).resolves.toBe(18);
        await expect(year.locator('[data-testid="yr-month"][data-kind="past"]').count()).resolves.toBe(11);
        await expect(year.locator('[data-testid="yr-month"][data-kind="now"]').getAttribute("data-month")).resolves.toBe("2027-04");
        await expect(year.locator('[data-testid="yr-month"][data-kind="ahead"]').count()).resolves.toBe(6);
        await expect(year.getByText("Faded = ahead, from bills, income and planned trips").count()).resolves.toBe(1);
        await expect(year.getByTestId("yr-line").innerText().then(flat)).resolves.toMatch(/^\$[\d,]+ more (in than out|out than in) · trips kept apart: \d+ trips?, \$[\d,]+$/);
        if (SHOTS) await year.screenshot({ path: `${SHOTS}/year132-both-${device}.png` });

        // The three views.
        await year.getByRole("button", { name: "Next 6 months" }).click();
        await expect(months.count()).resolves.toBe(6);
        await year.getByRole("button", { name: "May 2026 – Apr 2027" }).click();
        await expect(months.count()).resolves.toBe(12);
        await year.getByRole("button", { name: "Both" }).click();
        await expect(months.count()).resolves.toBe(18);

        // Tap March 2027: its bills, everyday and income (a sheet on a phone).
        await year.locator('[data-testid="yr-month"][data-month="2027-03"]').click();
        const detail = phone ? page.getByRole("dialog", { name: "Mar 2027" }).getByTestId("yr-detail") : year.getByTestId("yr-detail");
        const text = flat(await detail.innerText());
        expect(text).toMatch(/Bills \$[\d,]+ Everyday \$[\d,]+ .*Income \+?\$[\d,]+/);
        if (SHOTS) await (phone ? page : year).screenshot({ path: `${SHOTS}/year132-month-${device}.png` });
        if (phone) await page.getByRole("dialog", { name: "Mar 2027" }).getByRole("button", { name: "Close" }).click();
        // Keyboard: the chart is one tab stop; arrows move between months and Enter opens one.
        if (!phone) {
          await year.getByRole("listbox", { name: "Months" }).focus();
          await page.keyboard.press("ArrowLeft");   // from March, where the tap left it
          await page.keyboard.press("Enter");
          await expect(year.getByTestId("yr-detail").getByRole("heading").innerText().then(flat)).resolves.toBe("Feb 2027");
        }
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    }, 120_000);
  });
}
