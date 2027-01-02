import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, newMoney, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 162 (owner: "Checking Balance shouldn't be updated in multiple places"): one balance per account. Money's
 * Update balances, Accounts and the cards show and set the same number, and a new debit card reuses the checking
 * balance instead of asking for it again. Synthetic demo only, 1 Apr 2027.
 */
const navOf = (page: Page, phone: boolean) => page.getByTestId(phone ? "bar-r1" : "nav-r1");
const tab = (page: Page, phone: boolean, name: string) => navOf(page, phone).getByRole("link", { name, exact: true }).click();
const flat = (t: string) => t.replace(/\s+/g, " ").trim();

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: The checking balance is set once and every place shows and changes the same number", async () => {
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
        await page.getByTestId("money-home").waitFor();

        // Set it once in Update balances.
        await page.getByTestId("mh-update-balances").click();
        await page.getByTestId("mh-bal-chk").fill("4321");
        await page.getByTestId("mh-bal-save").click();

        // Accounts shows the same number, and a change there is what Update balances shows.
        await page.getByTestId("mv-records").click();
        await page.getByTestId("money-hub").getByRole("tab", { name: "Accounts" }).click();
        const acct = page.getByRole("region", { name: /accounts & balances/i });
        await expect(acct.getByTestId("acct-bal-chk").inputValue()).resolves.toBe("4321.00");
        await expect(acct.getByTestId("acct-one").innerText()).resolves.toMatch(/same balance Money's Update balances and your cards use/);
        await expect(acct.getByRole("button", { name: "Save balances" }).isDisabled()).resolves.toBe(true);   // nothing changed yet
        await acct.getByTestId("acct-bal-chk").fill("4000");
        await acct.getByRole("button", { name: "Save balances" }).click();
        await acct.getByText("Balances saved. Money shows the same numbers.").waitFor();
        if (SHOTS) await acct.screenshot({ path: `${SHOTS}/bal162-accounts-${device}.png` });
        await tab(page, phone, "Money");
        await page.getByTestId("mh-update-balances").click();
        await expect(page.getByTestId("mh-bal-chk").inputValue()).resolves.toBe("4000.00");
        await page.keyboard.press("Escape");

        await page.clock.setFixedTime(new Date("2027-04-01T10:05:00"));   // a few minutes later: spending after a balance is set moves it
        // A new debit card joins checking and reuses its balance: no second question.
        await page.getByTestId("mv-add").click();
        await page.getByTestId("expense-text").fill("Coffee");
        await page.getByTestId("expense-amount").fill("5");
        await page.getByTestId("expense-card-new").click();
        await page.getByTestId("expense-card-name").fill("Green debit");
        await page.getByTestId("expense-card-debit").click();
        await expect(page.getByTestId("expense-card-bal").count()).resolves.toBe(0);
        await expect(page.getByTestId("expense-card-uses").innerText().then(flat)).resolves.toBe("Uses the Demo Checking balance you already set: $4,000.00. Change it in Money → Update balances.");
        if (SHOTS) await page.getByTestId("expense-card-newform").screenshot({ path: `${SHOTS}/bal162-debit-${device}.png` });
        await page.getByTestId("expense-save").click();
        await page.getByTestId("expense-save").waitFor({ state: "detached" });
        await page.getByTestId("mh-update-balances").click();
        await expect(page.getByTestId("mh-bal-chk").inputValue()).resolves.toBe("3995.00");   // the one balance, less the coffee
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    });
  });
}
