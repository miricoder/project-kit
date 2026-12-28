import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 130 (PBI 38.1 to 38.3, deck slides 20 and 21): set up a card, see what you owe and when it's due,
 * plan a card payment (full, statement, minimum or own), and a card due with nothing planned is listed in Check
 * with "Plan $X on date?". Nothing is ever paid by itself. Synthetic demo on 1 Apr 2027 (Demo Card, Demo Checking).
 */
const navOf = (page: Page, phone: boolean) => page.getByTestId(phone ? "bar-r1" : "nav-r1");
const tab = (page: Page, phone: boolean, name: string) => navOf(page, phone).getByRole("link", { name, exact: true }).click();
const flat = (t: string) => t.replace(/\s+/g, " ").trim();

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: Set up a card, plan its payment from Check or the sheet, and nothing is paid by itself", async () => {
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
        const card = page.getByTestId("money-cards");
        await card.scrollIntoViewIfNeeded();
        await expect(card.getByRole("heading", { name: "Cards as of today" }).count()).resolves.toBe(1);
        const credit = card.locator('[data-testid="card-line"][data-name="Demo Card"]');
        const owed = flat(await credit.getByTestId("card-balance").innerText());
        expect(owed).toMatch(/^\$[\d,]+\.\d\d owed$/);
        await expect(credit.getByTestId("card-detail").innerText()).resolves.toBe("statement, due day and minimum not set");
        await expect(card.getByTestId("card-check").count()).resolves.toBe(0);

        // Set up: statement $860, due on the 9th, minimum $35.
        await credit.getByRole("button", { name: "Set up Demo Card" }).click();
        const setup = page.getByRole("dialog", { name: /Demo Card · credit card/ });
        await setup.getByLabel("Statement balance").fill("860");
        await setup.getByLabel("Due day of the month").fill("9");
        await setup.getByLabel("Minimum payment").fill("35");
        await setup.getByRole("button", { name: "Save card" }).click();
        await expect(credit.getByTestId("card-detail").innerText()).resolves.toBe("statement $860.00 · due Apr 9 · minimum $35.00");

        // Due with nothing planned: listed in Check with a one-tap offer 2 days before the due date.
        const check = card.getByTestId("card-check");
        await expect(check.innerText().then(flat)).resolves.toBe("Check · Demo Card due Apr 9, nothing planned Plan $860.00 on Apr 7?");
        if (SHOTS) await card.screenshot({ path: `${SHOTS}/cards130-check-${device}.png` });
        await check.getByRole("button", { name: "Plan $860.00 on Apr 7?" }).click();
        await expect(credit.getByTestId("card-planned").innerText()).resolves.toBe("Payment planned: $860.00 on Apr 7");
        await expect(check.count()).resolves.toBe(0);
        await expect(card.getByTestId("cards-msg").innerText()).resolves.toMatch(/^Planned: \$860\.00 to Demo Card on Apr 7\. Undo$/);
        // Undo takes the plan back and the card is listed in Check again.
        await card.getByTestId("cards-msg").getByRole("button", { name: "Undo" }).click();
        await expect(credit.getByTestId("card-planned").count()).resolves.toBe(0);
        await expect(check.count()).resolves.toBe(1);

        // Plan a card payment in the sheet: the minimum, from checking, on Apr 8.
        await card.getByRole("button", { name: "Plan a card payment" }).click();
        const sheet = page.getByRole("dialog", { name: "Plan a card payment" });
        await expect(sheet.getByLabel("To card").inputValue()).resolves.toBe("card");
        await expect(sheet.getByLabel("Date").inputValue()).resolves.toBe("2027-04-07");
        await expect(sheet.getByRole("radio", { name: "Statement $860.00" }).isChecked()).resolves.toBe(true);
        await expect(sheet.getByRole("radio", { name: new RegExp(`^Full ${owed.replace(" owed", "").replace(/[$.]/g, "\\$&")}$`) }).count()).resolves.toBe(1);
        await sheet.getByRole("radio", { name: "Minimum $35.00" }).check();
        await expect(sheet.getByLabel("From").locator("option:checked").innerText()).resolves.toBe("Demo Checking");
        await sheet.getByLabel("Date").fill("2027-04-08");
        await sheet.getByRole("button", { name: "Plan $35.00" }).click();
        await expect(credit.getByTestId("card-planned").innerText()).resolves.toBe("Payment planned: $35.00 on Apr 8");
        await expect(check.count()).resolves.toBe(0);

        // Own amount, by editing the plan.
        await credit.getByTestId("card-planned").click();
        await sheet.getByRole("radio", { name: "Own" }).check();
        await sheet.getByLabel("Own amount").fill("500");
        await sheet.getByRole("button", { name: "Plan $500.00" }).click();
        await expect(credit.getByTestId("card-planned").innerText()).resolves.toBe("Payment planned: $500.00 on Apr 8");

        // A debit card spends straight from checking.
        await card.getByRole("button", { name: "Debit card" }).click();
        const deb = page.getByRole("dialog", { name: "Debit card" });
        await deb.getByLabel("Card name").fill("Demo debit card");
        await deb.getByRole("button", { name: "Save debit card" }).click();
        const debit = card.locator('[data-testid="card-line"][data-name="Demo debit card"]');
        await expect(debit.getByTestId("card-detail").innerText()).resolves.toBe("spends straight from Demo Checking");
        if (SHOTS) await card.screenshot({ path: `${SHOTS}/cards130-cards-${device}.png` });

        // Never paid by itself: after reload, still planned, and what you owe is unchanged.
        await page.reload();
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByRole("button", { name: /^unlock/i }).click();
        await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
        await tab(page, phone, "Money");
        await card.scrollIntoViewIfNeeded();
        await expect(credit.getByTestId("card-planned").innerText()).resolves.toBe("Payment planned: $500.00 on Apr 8");
        await expect(credit.getByTestId("card-balance").innerText().then(flat)).resolves.toBe(owed);
        await expect(debit.count()).resolves.toBe(1);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    }, 120_000);
  });
}
