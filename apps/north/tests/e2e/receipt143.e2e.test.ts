import { afterAll, describe, expect, it } from "vitest";
import type { BrowserContext, Locator } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Owner 2026-12-29 (PBI 45, slice 143): on a store run, Scan receipt reads the photo on the phone (the real reader,
 * no stand-in), lists each line with its price and class to check, checks them against the receipt's own subtotal and
 * total, and Approve counts them as spent today. The receipt is made up and drawn by the test itself.
 */
const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };
const sp = "&nbsp;".repeat(6);
async function receiptPhoto(ctx: BrowserContext): Promise<Buffer> {
  const p = await ctx.newPage();
  await p.setViewportSize({ width: 420, height: 560 });
  await p.setContent(`<body style="margin:0;background:#cfcfcf"><div style="font:15px 'Courier New',monospace;background:#fbfaf5;width:340px;margin:20px auto;padding:18px;transform:rotate(-1.5deg);color:#222">
    <div style="text-align:center">DEMO MART #0412<br>123 SAMPLE ST</div><br>
    DISH SOAP 24OZ${sp}3.49<br>GLASS WIPES${sp}${sp}4.99<br>AA BATTERIES 8PK${sp}9.99<br>BANANAS 2.1LB @0.59${sp}1.24<br>TOOTHPASTE${sp}${sp}2.79<br><br>
    SUBTOTAL${sp}${sp}22.50<br>TAX 8.25%${sp}${sp}1.86<br>TOTAL${sp}${sp}${sp}24.36<br>VISA ****1111${sp}24.36</div></body>`);
  const shot = await p.screenshot({ scale: "device" });
  await p.close();
  return shot;
}

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: I scan a store run's receipt, check its lines against its total, and approve them as spent today", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark", deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark", deviceScaleFactor: 2 });
      ctx.setDefaultTimeout(20_000);
      const photo = await receiptPhoto(ctx);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      const sent: string[] = []; page.on("request", (r) => { if (!r.url().startsWith(baseURL())) sent.push(r.url()); });
      try {
        await page.clock.install({ time: new Date("2027-03-03T17:30:00") });
        await page.goto(baseURL() + "/");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
        await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
        await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });
        await (phone ? page.locator(".bottomnav").getByRole("link", { name: "Plan" }) : page.getByRole("link", { name: "Plan", exact: true }).first()).click();
        await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
        await page.getByTestId("view-windows").waitFor();
        if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");

        // Window 17:30 with the plan "Target Run", made a store run.
        await page.getByTestId("start-window").click();
        const st = page.getByTestId("start-sheet");
        await st.getByTestId("start-time").fill("17:30");
        await st.getByRole("button", { name: "1 h", exact: true }).click();
        await st.getByTestId("start-go").click();
        const f = page.getByRole("form", { name: "Add a plan" });
        await (await mid(f.getByLabel("New plan"))).fill("Target Run");
        await f.getByRole("button", { name: "Add", exact: true }).click();
        await (await mid(page.getByTestId("win-plan").locator(".win-plan-main", { hasText: "Target Run" }))).click();
        const q = page.getByTestId("sheet-actions");
        await expect(q.getByTestId("receipt-scan").count()).resolves.toBe(0);
        await q.getByTestId("store-run-toggle").click();

        // Scan: read on this phone, nothing sent anywhere else.
        await q.getByTestId("receipt-file").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: photo });
        const rv = q.getByTestId("receipt-review");
        await rv.waitFor({ timeout: 90_000 });
        expect(sent).toEqual([]);
        await expect(rv.getByTestId("receipt-store").inputValue()).resolves.toBe("DEMO MART #0412");
        const texts = () => rv.getByTestId("receipt-line-text").evaluateAll((es) => es.map((e) => (e as HTMLInputElement).value));
        const prices = () => rv.getByTestId("receipt-line-price").evaluateAll((es) => es.map((e) => (e as HTMLInputElement).value));
        await expect(texts()).resolves.toEqual([expect.stringMatching(/^DISH SOAP 24/), "GLASS WIPES", "AA BATTERIES 8PK", expect.stringMatching(/^BANANAS 2\.1LB/), "TOOTHPASTE"]);
        await expect(prices()).resolves.toEqual(["3.49", "4.99", "9.99", "1.24", "2.79"]);
        await expect(rv.getByTestId("receipt-line-class").evaluateAll((es) => es.map((e) => (e as HTMLSelectElement).value))).resolves.toEqual(["Household", "Household", "Household", "Groceries", "Personal care"]);
        await expect(rv.getByTestId("receipt-check").innerText()).resolves.toBe("✓ The lines add up to $22.50, the receipt's subtotal. With $1.86 tax: $24.36, its total.");
        await expect(rv.getByTestId("receipt-approve").innerText()).resolves.toBe("Approve $24.36");

        // A misread price shows the difference; fixing it clears it.
        await rv.getByRole("textbox", { name: "Price of GLASS WIPES" }).fill("4.90");
        await expect(rv.getByTestId("receipt-check").innerText()).resolves.toBe("The lines add up to $22.41, but the receipt's subtotal is $22.50: $0.09 is missing. Fix a price or add a line.");
        await expect(rv.getByTestId("receipt-approve").innerText()).resolves.toBe("Approve $24.27 with the difference");
        await rv.getByRole("textbox", { name: "Price of GLASS WIPES" }).fill("4.99");
        // I set the batteries' class myself.
        await rv.getByRole("combobox", { name: "Class of AA BATTERIES 8PK" }).selectOption("Electronics");
        // A class of my own for the soap.
        await rv.getByRole("combobox", { name: "Class of DISH SOAP" , exact: false }).selectOption("+ New class…");
        await expect(rv.getByTestId("receipt-approve").isDisabled()).resolves.toBe(true);
        await rv.getByTestId("receipt-line-class-new").fill("Kitchen");
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/143-${device}-review.png` });
        if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
        await rv.getByTestId("receipt-approve").click();

        await expect(q.getByTestId("receipt-done").innerText()).resolves.toBe("Receipt added: 5 lines and tax, $24.36 spent at DEMO MART #0412.");
        await expect(q.getByTestId("store-run-sum").innerText()).resolves.toBe("6 of 6 bought · Paid $24.36 · Total $24.36");
        await expect(q.getByTestId("action-cls").allInnerTexts()).resolves.toEqual(["Kitchen", "Household", "Electronics", "Groceries", "Personal care", "Tax"]);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/143-${device}-approved.png` });
        await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
        // The row's 🛒 list opens with Scan receipt for the next run, and the lines kept.
        const chip = page.getByTestId("win-plan").filter({ has: page.locator(".win-plan-main", { hasText: "Target Run" }) }).getByTestId("row-actions");
        await (await mid(chip)).click();
        const qq = page.getByTestId("actions-quick");
        await expect(qq.getByTestId("store-run-sum").innerText()).resolves.toBe("Plan · 6 of 6 bought · Paid $24.36 · Total $24.36");
        await expect(qq.getByTestId("receipt-scan").innerText()).resolves.toMatch(/Scan receipt/);
        await page.keyboard.press("Escape");

        // Spent today counts the store run's total; tapping it shows what the money went on.
        const sum = page.getByTestId("day-summary");
        await expect(sum.getByTestId("sum-spent").innerText()).resolves.toBe("$24.36");
        await sum.getByTestId("sum-spent-open").click();
        const spent = page.getByRole("dialog", { name: "Spent today" });
        await expect(spent.getByTestId("spent-list").getByTestId("spent-line").allInnerTexts()).resolves.toEqual(
          ["DISH SOAP 24", "GLASS WIPES", "AA BATTERIES 8PK", "BANANAS 2.1LB", "TOOTHPASTE", "Tax"].map((t) => expect.stringContaining(t)));
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/143-${device}-spent.png` });
        expect(sent).toEqual([]);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    });
  });
}
