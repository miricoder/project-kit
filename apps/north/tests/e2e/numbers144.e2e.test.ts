import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 144 (asks review step 1, the number check): Money counts each amount once. A card balance entered on a
 * date already holds the payments before it; the year starts at the first record, as Your year does; a refund is
 * less spending, not income; a stay paid by payments that add up to its price is counted once. A synthetic file
 * in an empty workspace only.
 */
const flat = (t: string) => t.replace(/\s+/g, " ").trim();
const ROWS = [
  "account,2027-03-01,,Demo Checking,1000.00,,checking,,,,,,",
  "account,2027-03-01,,Demo Card,300.00,,card,,,,,,",
  "transaction,2027-02-10,,Sample Town Airbnb,-200.00,Demo Card,,lodging,,Spring trip,,no,",
  "transaction,2027-02-20,,Sample Hotel,-50.00,Demo Card,,lodging,,Spring trip,,no,",
  "transaction,2027-03-05,,Example Grocer,-20.00,Demo Card,,groceries,,,,,",
  "transaction,2027-03-12,,Sample Town Airbnb refund,30.00,Demo Card,,refund,,Spring trip,,no,",
  "recurring,2027-03-05,,Net pay,1000.00,,,income,biweekly,,,,",
  "recurring,2026-06-01,,Phone plan,-50.00,,,phone,monthly,,,,",
  "stay,2027-03-10,2027-03-14,Sample Town,50.00,,,lodging,,Spring trip,non-schengen,no,",
];

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: Money's numbers match my file: cards owed, by Dec 31, the year and trips", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } });
      ctx.setDefaultTimeout(20_000);
      const page: Page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      try {
        await page.clock.setFixedTime(new Date("2027-03-31T12:00:00"));
        await page.goto(baseURL() + "/?layout=r1");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: "Start an empty workspace" }).click();
        await page.addLocatorHandler(page.locator("dialog[open]").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });
        await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
        await page.getByTestId(phone ? "bar-r1" : "nav-r1").getByRole("link", { name: "Money", exact: true }).click();
        // An empty workspace opens on "Bring in your data".
        await page.getByRole("button", { name: "Import a file" }).click();
        const { NORTH_TEMPLATE_HEADER } = await import("@north/domain");
        await page.getByLabel("Choose a file to import").setInputFiles({ name: "history.csv", mimeType: "text/csv", buffer: Buffer.from([NORTH_TEMPLATE_HEADER, ...ROWS].join("\n") + "\n") });
        await page.getByRole("button", { name: /approve import/i }).click();
        // Your year from the import: Feb 10 (the first record) to Mar 31. Pay $2,000 in; out: phone $50 (Mar 1),
        // the trip's $200 and $50 less the $30 refund, groceries $20 = $290. The stay's own $200 is not added again.
        await expect(page.getByTestId("upload-year").innerText().then(flat)).resolves.toMatch(/\+\$1,710 /);

        await page.getByRole("button", { name: "Back to the new Money view" }).click();
        await page.getByTestId("mv-span-day").click();
        const have = page.getByTestId("money-view");
        // Card: $300 owed on Mar 1. The $200 and $50 before it are already in it; since then $20 spent and $30 back.
        await expect(have.innerText().then(flat)).resolves.toMatch(/Checking and cash \$1,000 Cards owed \$290 /);

        await page.getByTestId("mv-span-year").click();
        const hero = flat(await page.getByTestId("mv-hero").innerText());
        // 22 paychecks from Mar 5; the phone bill from Mar 1 to Dec 1 (Jan and Feb 1 are before the first record);
        // trips $220; groceries $20. The refund is not income.
        expect(hero).toBe("2027 SINCE FEB 10, YOUR FIRST RECORD: WHAT YOU KEEP $21,260 about $65 a day $22,000 comes in, $740 goes out (spent so far $290, the rest expected).");
        await expect(page.getByTestId("mv-where").innerText().then(flat)).resolves.toMatch(/Phone & data \$500 .*Trips & events \$220 /);
        // By Dec 31 = $1,000 − $290 owed + $20,000 still to come in − $450 of phone bills still due.
        await expect(have.innerText().then(flat)).resolves.toMatch(/By Dec 31 \$20,260 /);
        if (SHOTS) await have.screenshot({ path: `${SHOTS}/numbers144-year-${device}.png` });
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    }, 120_000);
  });
}
