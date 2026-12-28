import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 131 (PBI 38.4 and 38.5, deck slide 21, design A): a card payment lands on its day as an amber card on top
 * of its window (or on Today), the Next tile shows it, Paid records it (checking down, owed down) with Undo, and
 * Move date moves it. Synthetic demo on 1 Apr 2027 (Demo Card, Demo Checking).
 */
const navOf = (page: Page, phone: boolean) => page.getByTestId(phone ? "bar-r1" : "nav-r1");
const tab = (page: Page, phone: boolean, name: string) => navOf(page, phone).getByRole("link", { name, exact: true }).click();
const flat = (t: string) => t.replace(/\s+/g, " ").trim();
const cents = (t: string) => Math.round(Number(t.replace(/[^\d.]/g, "")) * 100);

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: A card payment shows on its day in its window and on the Next tile, and Paid records it with Undo", async () => {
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
        const nextBefore = flat(await page.getByTestId("glance-next").innerText());

        // Money: set up Demo Card and plan $860 from Demo Checking for today.
        await tab(page, phone, "Money");
        const card = page.getByTestId("money-cards");
        await card.scrollIntoViewIfNeeded();
        const credit = card.locator('[data-testid="card-line"][data-name="Demo Card"]');
        await credit.getByRole("button", { name: "Set up Demo Card" }).click();
        const setup = page.getByRole("dialog", { name: /Demo Card · credit card/ });
        await setup.getByLabel("Statement balance").fill("860");
        await setup.getByLabel("Due day of the month").fill("9");
        await setup.getByRole("button", { name: "Save card" }).click();
        const owedBefore = cents(await credit.getByTestId("card-balance").innerText());
        await card.getByRole("button", { name: "Plan a card payment" }).click();
        const sheet = page.getByRole("dialog", { name: "Plan a card payment" });
        await sheet.getByLabel("Date").fill("2027-04-01");
        await sheet.getByRole("button", { name: "Plan $860.00" }).click();
        await expect(credit.getByTestId("card-planned").innerText()).resolves.toBe("Payment planned: $860.00 on Apr 1");

        // Today: the amber payment card, on top of the first open window today (or on Today), and on the Next tile.
        await tab(page, phone, "Today");
        const pay = page.getByTestId("pay-card");
        await pay.first().waitFor();
        await expect(pay.count()).resolves.toBe(1);
        await expect(pay.innerText().then(flat)).resolves.toBe("$ Card payment · today $860.00 → Demo Card from Demo Checking · due Apr 9 Paid Move date");
        const inWindow = await pay.evaluate((el) => el.closest('[data-testid="window-row"]')?.getAttribute("data-title") ?? (el.closest('[data-testid="pay-today"]') ? "today" : "?"));
        // No window today in the demo: it is on top of Today.
        expect(inWindow).toBe("today");
        await expect(page.getByTestId("glance-next").innerText().then(flat)).resolves.toBe("Next · pay $860 → Demo Card");
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/cards131-today-${device}.png` });

        // Move date: to tomorrow, then back with Undo.
        await pay.getByRole("button", { name: "Move date" }).click();
        const mv = page.getByRole("dialog", { name: "Move date" });
        await mv.getByLabel("New date").fill("2027-04-02");
        await mv.getByRole("button", { name: "Move to Apr 2" }).click();
        await expect(page.getByTestId("pay-undo").innerText().then(flat)).resolves.toBe("Card payment moved to Apr 2. Undo");
        await expect(pay.count()).resolves.toBe(0);
        await expect(page.getByTestId("glance-next").innerText().then(flat)).resolves.toBe(nextBefore);
        await page.getByRole("button", { name: "Next day" }).click();
        await expect(pay.innerText().then(flat)).resolves.toMatch(/^\$ Card payment · tomorrow \$860\.00 → Demo Card/);
        await page.getByRole("button", { name: "Previous day" }).click();
        await page.getByTestId("pay-undo").getByRole("button", { name: "Undo" }).click();
        await expect(pay.count()).resolves.toBe(1);

        // Paid: recorded, checking down and owed down; Undo puts it back.
        await pay.getByRole("button", { name: "Paid" }).click();
        await expect(page.getByTestId("pay-undo").innerText().then(flat)).resolves.toBe("Paid: $860.00 from Demo Checking to Demo Card. Checking and what you owe are updated. Undo");
        await expect(pay.count()).resolves.toBe(0);
        await expect(page.getByTestId("glance-next").innerText().then(flat)).resolves.toBe(nextBefore);
        await tab(page, phone, "Money");
        await card.scrollIntoViewIfNeeded();
        await expect(credit.getByTestId("card-balance").innerText().then(cents)).resolves.toBe(owedBefore - 86_000);
        await expect(credit.getByTestId("card-planned").count()).resolves.toBe(0);
        await expect(card.getByTestId("card-check").count()).resolves.toBe(0);
        await tab(page, phone, "Today");
        await page.getByTestId("pay-undo").getByRole("button", { name: "Undo" }).click();
        await expect(pay.count()).resolves.toBe(1);
        await tab(page, phone, "Money");
        await card.scrollIntoViewIfNeeded();
        await expect(credit.getByTestId("card-balance").innerText().then(cents)).resolves.toBe(owedBefore);
        await expect(credit.getByTestId("card-planned").innerText()).resolves.toBe("Payment planned: $860.00 on Apr 1");

        // With a window today, the payment is the first thing on top of that window.
        await tab(page, phone, "Today");
        await page.getByTestId("start-window").click();
        const st = page.getByTestId("start-sheet");
        await st.getByTestId("start-title").fill("Admin");
        await st.getByRole("button", { name: "1 h", exact: true }).click();
        await st.getByTestId("start-go").click();
        const row = page.locator('[data-testid="window-row"][data-title="Admin"]');
        await row.waitFor();
        await expect(row.getByTestId("pay-card").count()).resolves.toBe(1);
        await expect(row.getByTestId("pay-card").evaluate((el) => el.parentElement!.classList.contains("window-card") && el.parentElement!.firstElementChild === el)).resolves.toBe(true);
        await expect(page.getByTestId("pay-today").count()).resolves.toBe(0);
        if (SHOTS) await row.screenshot({ path: `${SHOTS}/cards131-window-${device}.png` });
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    }, 150_000);
  });
}
