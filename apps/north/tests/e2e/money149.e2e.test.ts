import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, newMoney, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 149 (PBI 54, the owner's Money design): the Money home. Net worth ring, income per hour to year with
 * changes, start and stop, income NORTH finds in a bank file, a card on every expense, card balances, a what-if.
 * Synthetic demo only (invented payer "BLUEBIRD LLC"), 1 Apr 2027.
 */
const navOf = (page: Page, phone: boolean) => page.getByTestId(phone ? "bar-r1" : "nav-r1");
const tab = (page: Page, phone: boolean, name: string) => navOf(page, phone).getByRole("link", { name, exact: true }).click();
const flat = (t: string) => t.replace(/\s+/g, " ").trim();
const CSV = (header: string) => [header,
  ...["2026-12-10", "2027-01-11", "2027-02-10", "2027-03-10"].map((d) => `transaction,${d},,BLUEBIRD LLC ACH,1200.00,Demo Checking,,income,,,,,`),
].join("\n") + "\n";

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: Money tracks my income, cards and net worth for me", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      await newMoney(ctx);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      try {
        await page.clock.setFixedTime(new Date("2027-04-01T10:00:00"));
        await page.goto(baseURL() + "/?layout=r1");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
        await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
        await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });

        await tab(page, phone, "Money");
        const home = page.getByTestId("money-home");
        await home.waitFor();
        await expect(page.getByTestId("mv-previous").count()).resolves.toBe(0);

        // Net worth: checking $7,100 + wallet $437.50 − card owed $930.60.
        await expect(page.getByTestId("mh-worth").textContent()).resolves.toBe("$6,607");
        await expect(page.getByTestId("mh-owed").innerText().then(flat)).resolves.toBe("Owed on cards $931");
        if (SHOTS) await home.screenshot({ path: `${SHOTS}/money149-home-${device}.png` });

        // Income per month, year, quarter and hour ($3,100 every 2 weeks).
        const rate = () => page.getByTestId("mh-income-rate").first().innerText().then(flat);
        await expect(rate()).resolves.toBe("$6,717 /month");
        await page.getByTestId("mh-unit-year").click(); await expect(rate()).resolves.toBe("$80,600 /year");
        await page.getByTestId("mh-unit-quarter").click(); await expect(rate()).resolves.toBe("$20,150 /quarter");
        await page.getByTestId("mh-unit-hour").click(); await expect(rate()).resolves.toBe("$38.75 /hour");

        // Change it: $3,200, W-2, 37.5 hours a week.
        await page.getByTestId("mh-income-row").first().click();
        await page.getByTestId("mh-inc-pay").fill("3200");
        await page.getByTestId("mh-inc-type").selectOption("W-2");
        await page.getByTestId("mh-inc-hours").fill("37.5");
        await expect(page.getByTestId("mh-inc-rates").innerText()).resolves.toContain("$42.67/hour");
        await page.getByTestId("mh-inc-save").click();
        await expect(rate()).resolves.toBe("$42.67 /hour");
        await expect(page.getByTestId("mh-income-row").first().innerText().then(flat)).resolves.toContain("W-2 · $3,200.00 every 2 weeks");

        // Stop it today with a reason, then start it again.
        await page.getByTestId("mh-income-row").first().click();
        await page.getByTestId("mh-inc-reason").selectOption("Changed job");
        await page.getByTestId("mh-inc-stop").click();
        await expect(page.getByTestId("mh-msg").innerText()).resolves.toBe("Salary (demo) stops today (changed job).");
        await expect(page.getByTestId("mh-income-row").first().innerText().then(flat)).resolves.toContain("stops");
        await page.getByTestId("mh-income-row").first().click();
        await page.getByTestId("mh-inc-end").fill("");
        await page.getByTestId("mh-inc-save").click();
        await expect(page.getByTestId("mh-income-row").first().innerText().then(flat)).resolves.not.toContain("stop");

        // Add an income: rent $950 a month.
        await page.getByTestId("mh-unit-month").click();
        await page.getByTestId("mh-add-income").click();
        await page.getByTestId("mh-inc-name").fill("Rent from unit B");
        await page.getByTestId("mh-inc-pay").fill("950");
        await page.getByTestId("mh-inc-type").selectOption("Rental");
        await page.getByTestId("mh-inc-save").click();
        await expect(page.getByTestId("mh-income-total").innerText().then(flat)).resolves.toBe("Total running now $7,883 /month");

        // A card on every expense: a new credit card with $100 owed, then the same card again.
        await page.getByTestId("mv-add").click();
        await page.getByTestId("expense-text").fill("Lunch");
        await page.getByTestId("expense-amount").fill("18.50");
        await page.getByTestId("expense-card-new").click();
        await page.getByTestId("expense-card-name").fill("Blue card");
        await page.getByTestId("expense-card-bal").fill("100");
        await page.getByTestId("expense-save").click();
        await page.getByTestId("expense-save").waitFor({ state: "detached" });
        const blue = page.getByTestId("mh-card").filter({ hasText: "Blue card" });
        await expect(blue.innerText().then(flat)).resolves.toBe("Credit · owed Blue card $118.50");
        await page.getByTestId("mv-add").click();
        await expect(page.getByTestId("expense-card-same").innerText().then(flat)).resolves.toBe("Blue card, same as last time. Another card");
        await expect(page.getByTestId("expense-card-balance").innerText().then(flat)).resolves.toMatch(/^Owed now \$118\.50\./);
        await page.getByTestId("expense-text").fill("Taxi");
        await page.getByTestId("expense-amount").fill("10");
        await expect(page.getByTestId("expense-card-balance").innerText().then(flat)).resolves.toMatch(/^Owed now \$118\.50, \$128\.50 after this\./);
        await page.getByTestId("expense-save").click();
        await page.getByTestId("expense-save").waitFor({ state: "detached" });
        await expect(blue.innerText().then(flat)).resolves.toBe("Credit · owed Blue card $128.50");

        // Fix a card's balance: it owes $50 now.
        await blue.click();
        await page.getByTestId("mh-card-bal").fill("50");
        await page.getByTestId("mh-card-save").click();
        await expect(blue.innerText().then(flat)).resolves.toBe("Credit · owed Blue card $50.00");

        // Update balances: checking shows $5,000.
        await page.getByTestId("mh-update-balances").click();
        await page.getByTestId("mh-bal-chk").fill("5000");
        await page.getByTestId("mh-bal-save").click();
        await expect(page.getByTestId("mh-worth").textContent()).resolves.toBe("$4,457");

        // A what-if: $500 more a month is $6,000 more in 12 months. Nothing is saved.
        await page.getByTestId("mh-wi-add").fill("500");
        await expect(page.getByTestId("mh-wi-result").innerText()).resolves.toContain("+$6,000");

        // Found for you: a bank file with 4 monthly pays from a new payer.
        await page.getByTestId("mv-records").click();
        await page.getByTestId("money-hub").getByRole("tab", { name: "Import" }).click();
        const { NORTH_TEMPLATE_HEADER } = await import("@north/domain");
        await page.getByLabel("Choose a file to import").setInputFiles({ name: "pays.csv", mimeType: "text/csv", buffer: Buffer.from(CSV(NORTH_TEMPLATE_HEADER)) });
        await page.getByRole("button", { name: /approve import/i }).click();
        const find = page.getByTestId("mh-find").first();
        await find.waitFor();
        await expect(find.innerText().then(flat)).resolves.toMatch(/^\$1,200 every month, 4 times/);
        await expect(page.getByTestId("mh-find-type").inputValue()).resolves.toBe("1099");
        await page.getByTestId("mh-find-yes").click();
        await expect(page.getByTestId("mh-find").count()).resolves.toBe(0);
        await expect(page.getByTestId("mh-income-row").filter({ hasText: "Bluebird LLC" }).innerText().then(flat)).resolves.toContain("1099 · $1,200.00 every month");

        if (SHOTS) await home.screenshot({ path: `${SHOTS}/money149-after-${device}.png` });
        const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(sideways).toBeLessThanOrEqual(1);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    });
  });
}
