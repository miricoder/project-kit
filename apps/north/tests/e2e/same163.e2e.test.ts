import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, newMoney, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 163 (owner: "why are there 2 checking accounts? The app should be smart enough to collect all checking
 * account information to a single total"). Synthetic demo only: a second checking account "Maple checking".
 */
const navOf = (page: Page, phone: boolean) => page.getByTestId(phone ? "bar-r1" : "nav-r1");
const tab = (page: Page, phone: boolean, name: string) => navOf(page, phone).getByRole("link", { name, exact: true }).click();
const flat = (t: string) => t.replace(/\s+/g, " ").trim();

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: Two checking accounts add up to one total, and combining them keeps everything with undo", async () => {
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
        await expect(page.getByTestId("mh-same").count()).resolves.toBe(0);   // one checking account: nothing to ask
        const worth = await page.getByTestId("mh-worth").textContent();

        // A second checking account with $1,000.
        await page.getByTestId("mv-records").click();
        await page.getByTestId("money-hub").getByRole("tab", { name: "Accounts" }).click();
        await page.getByRole("button", { name: "Add account" }).click();
        const add = page.getByRole("form", { name: "Add account" });
        await add.getByLabel("Account name").fill("Maple checking");
        await add.getByRole("button", { name: "Add account" }).click();
        const acct = page.getByRole("region", { name: /accounts & balances/i });
        const maple = acct.locator("label").filter({ hasText: "Balance of Maple checking" }).locator("input");
        await maple.fill("1000");
        await acct.getByRole("button", { name: "Save balances" }).click();
        await expect(acct.getByTestId("acct-total-checking").innerText().then(flat)).resolves.toBe("Checking · 2 accounts $8,100.00");

        // Money adds them up and asks if they are the same account.
        await tab(page, phone, "Money");
        await page.getByTestId("mh-update-balances").click();
        await expect(page.getByTestId("mh-baltotal-checking").innerText()).resolves.toBe("$8,100.00");
        if (SHOTS) await page.getByRole("dialog").screenshot({ path: `${SHOTS}/same163-balances-${device}.png` });
        await page.keyboard.press("Escape");
        await expect(page.getByTestId("mh-same-card").innerText().then(flat)).resolves.toBe("You have two checking accounts: Maple checking $1,000.00 and Demo Checking $7,100.00. Both count in your total. Are they the same account? Yes, combine them No, they're different");
        if (SHOTS) await page.getByTestId("mh-same").screenshot({ path: `${SHOTS}/same163-ask-${device}.png` });

        // Combine, keeping Demo Checking's balance: one account, $7,100.
        await page.getByTestId("mh-same-yes").click();
        await expect(page.getByTestId("mh-same-result").innerText().then(flat)).resolves.toBe("Demo Checking will show $7,100.00.");
        await page.getByTestId("mh-same-add").click();
        await expect(page.getByTestId("mh-same-result").innerText().then(flat)).resolves.toBe("Demo Checking will show $8,100.00.");
        await page.getByTestId("mh-same-keep").click();
        if (SHOTS) await page.getByRole("dialog").screenshot({ path: `${SHOTS}/same163-combine-${device}.png` });
        await page.getByTestId("mh-same-save").click();
        await expect(page.getByTestId("mh-msg").innerText().then(flat)).resolves.toBe("Combined: Maple checking is now part of Demo Checking, $7,100.00. Undo");
        await expect(page.getByTestId("mh-same").count()).resolves.toBe(0);
        await expect(page.getByTestId("mh-worth").textContent()).resolves.toBe(worth);
        await page.getByTestId("mh-update-balances").click();
        await expect(page.getByTestId("mh-balgroup-checking").locator("input").count()).resolves.toBe(1);
        await page.keyboard.press("Escape");

        // Undo brings Maple checking back; "they're different" keeps both and stops asking.
        await page.getByTestId("mh-undo").click();
        await page.getByTestId("mh-same-card").waitFor();
        await page.getByTestId("mh-same-no").click();
        await expect(page.getByTestId("mh-same").count()).resolves.toBe(0);
        await expect(page.getByTestId("mh-msg").innerText()).resolves.toBe("Kept apart. Both stay in your checking total.");
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    });
  });
}
