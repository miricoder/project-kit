import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 133 (PBI 8, deck slide 16, dashboard A): Money opens on one number, Safe to spend today, with three lines
 * under it (this month, next bill, check), Month first. Each line opens its detail; everything below stays.
 * Synthetic demo on 1 Apr 2027.
 */
const navOf = (page: Page, phone: boolean) => page.getByTestId(phone ? "bar-r1" : "nav-r1");
const tab = (page: Page, phone: boolean, name: string) => navOf(page, phone).getByRole("link", { name, exact: true }).click();
const flat = (t: string) => t.replace(/\s+/g, " ").trim();

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: Money opens on safe to spend today with three lines under it", async () => {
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
        const calm = page.getByTestId("money-calm");
        await calm.waitFor();
        // It is the first thing in Money, and on screen without scrolling.
        await expect(page.getByTestId("view-today").locator(":scope > *").first().getAttribute("data-testid")).resolves.toBe("money-calm");
        await expect(calm.isVisible()).resolves.toBe(true);
        await expect(calm.getByRole("heading", { name: "Money" }).count()).resolves.toBe(1);
        await expect(calm.getByTestId("calm-period").innerText()).resolves.toBe("April");
        // The demo: Demo Checking less Rent (demo) due today, over the 4 days to payday on Mon 5 Apr.
        await expect(calm.getByTestId("calm-safe").innerText().then(flat)).resolves.toBe("Safe to spend today $1,422 after the bills due before payday (Mon 5)");
        await expect(calm.getByTestId("calm-month").innerText().then(flat)).resolves.toMatch(/^This month \$[\d,]+ (ahead of|over) what you planned to spend/);
        await expect(calm.getByTestId("calm-next").innerText().then(flat)).resolves.toBe("Next bill Rent (demo) $1,850 Thu 1 · from Demo Checking ›");
        await expect(calm.getByTestId("calm-check").innerText().then(flat)).resolves.toBe("Check Nothing needs a look.");
        if (SHOTS) await calm.screenshot({ path: `${SHOTS}/calm133-${device}.png` });

        // This month opens the year; Next bill opens Commitments.
        await calm.getByTestId("calm-month").click();
        await expect.poll(() => page.getByTestId("your-year").evaluate((e) => Math.round(e.getBoundingClientRect().top))).toBeLessThan(200);
        await calm.scrollIntoViewIfNeeded();
        await calm.getByTestId("calm-next").click();
        await expect.poll(() => page.locator("#com-h").evaluate((e) => Math.round(e.getBoundingClientRect().top))).toBeLessThan(400);

        // A card due with nothing planned shows in Check; tapping it lists each thing with where to fix it.
        const credit = page.getByTestId("money-cards").locator('[data-testid="card-line"][data-name="Demo Card"]');
        await credit.scrollIntoViewIfNeeded();
        await credit.getByRole("button", { name: "Set up Demo Card" }).click();
        const setup = page.getByRole("dialog", { name: /Demo Card · credit card/ });
        await setup.getByLabel("Statement balance").fill("860");
        await setup.getByLabel("Due day of the month").fill("9");
        await setup.getByRole("button", { name: "Save card" }).click();
        await calm.scrollIntoViewIfNeeded();
        await expect(calm.getByTestId("calm-check").innerText().then(flat)).resolves.toBe("Check 1 thing Demo Card due Apr 9, nothing planned ›");
        await calm.getByTestId("calm-check").click();
        const list = calm.getByTestId("calm-checks");
        await expect(list.innerText().then(flat)).resolves.toBe("Demo Card due Apr 9, nothing planned Open cards");
        if (SHOTS) await calm.screenshot({ path: `${SHOTS}/calm133-check-${device}.png` });
        await list.getByRole("button", { name: "Open cards" }).click();
        await expect.poll(() => page.getByTestId("money-cards").evaluate((e) => Math.round(e.getBoundingClientRect().top))).toBeLessThan(200);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    }, 120_000);
  });
}
