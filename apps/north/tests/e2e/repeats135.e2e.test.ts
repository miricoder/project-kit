import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 135 (PBI 8.3, deck slide 14 "You say once; it asks, never guesses"): Repeats? on Add an expense makes a bill
 * on its real due days; the same thing three months running near the same day asks once in Check. Synthetic demo.
 */
const navOf = (page: Page, phone: boolean) => page.getByTestId(phone ? "bar-r1" : "nav-r1");
const tab = (page: Page, phone: boolean, name: string) => navOf(page, phone).getByRole("link", { name, exact: true }).click();
const flat = (t: string) => t.replace(/\s+/g, " ").trim();

const unlockAt = async (page: Page, when: string) => {
  await page.clock.setFixedTime(new Date(when));
  await page.reload();
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByRole("button", { name: /^unlock/i }).click();
  await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
};
let shotDevice = "phone";
const addExpense = async (page: Page, text: string, amount: string, repeat?: string) => {
  // Today's money opens Today at a glance, where + Expense lives (slice 125).
  await page.getByTestId("glance-row").getByTestId("glance-money").click();
  const sheet = page.getByRole("dialog", { name: "Today at a glance" });
  await sheet.getByTestId("day-summary").getByTestId("sum-add-expense").click();
  const d = page.getByRole("dialog", { name: "Add an expense today" });
  await d.getByTestId("expense-text").fill(text);
  await d.getByTestId("expense-amount").fill(amount);
  // Once is the default.
  await expect(d.getByTestId("expense-repeats").getByRole("button", { name: "Once" }).getAttribute("aria-pressed")).resolves.toBe("true");
  if (repeat) await d.getByTestId("expense-repeats").getByRole("button", { name: repeat }).click();
  if (repeat && SHOTS) await d.screenshot({ path: `${SHOTS}/repeats135-sheet-${shotDevice}.png` });
  await d.getByTestId("expense-save").click();
  await d.waitFor({ state: "hidden" });
  await sheet.getByRole("button", { name: "Close" }).click();
  await sheet.waitFor({ state: "hidden" });
};

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: I say an expense repeats, and a line three months running asks once", async () => {
      const phone = device === "phone";
      shotDevice = device;
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      try {
        await page.clock.setFixedTime(new Date("2027-02-01T08:00:00"));
        await page.goto(baseURL() + "/?layout=r1");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
        await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
        await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });

        // Three months running, near the 1st, about $20: typed as one-offs.
        await addExpense(page, "Mobile data", "20");
        await unlockAt(page, "2027-03-02T08:00:00");
        await addExpense(page, "Mobile data", "21");
        await unlockAt(page, "2027-04-01T08:00:00");
        await addExpense(page, "Mobile data", "20");

        // Repeats: rent typed once today becomes a monthly bill from the next due day.
        await addExpense(page, "Studio rent", "900", "Monthly");
        await expect(page.getByTestId("windows-msg").innerText()).resolves.toBe("Studio rent $900.00 spent today. It counts in the daily limit. It repeats monthly, as a bill from the next due day.");

        await tab(page, phone, "Money");
        const calm = page.getByTestId("money-calm");
        await calm.waitFor();
        const check = calm.getByTestId("calm-check");
        // The demo was made on 1 Feb, so its two balances are also old by 1 Apr; the question comes first.
        await expect(check.innerText().then(flat)).resolves.toBe("Check 3 things Mobile data, about $20, near the 1st, 3 months running. Make it a monthly bill? · and 2 more ›");
        await check.click();
        const ask = calm.getByTestId("bill-ask");
        await expect(ask.innerText().then(flat)).resolves.toBe("Mobile data, about $20, near the 1st, 3 months running. Make it a monthly bill? Monthly bill Not a bill");
        if (SHOTS) await calm.screenshot({ path: `${SHOTS}/repeats135-${device}.png` });
        await ask.getByRole("button", { name: "Monthly bill" }).click();
        await expect(calm.getByTestId("bill-said").innerText().then(flat)).resolves.toBe("Mobile data is a monthly bill: $20 near the 1st. Undo");
        await expect(calm.getByTestId("bill-ask").count()).resolves.toBe(0);
        await expect(check.innerText().then(flat)).resolves.toBe("Check 2 things ⌃");
        // Both bills are in Commitments, on their real days.
        await calm.getByTestId("calm-next").click();
        const rec = (name: string) => page.locator("#com-h").locator("xpath=ancestor::*[.//ul[contains(@class,'list')]][1]").locator("li", { hasText: name });
        await expect(rec("Studio rent").innerText().then(flat)).resolves.toMatch(/^Studio rent monthly, day 1 · COMMITTED \$900\.00/);
        await expect(rec("Mobile data").innerText().then(flat)).resolves.toMatch(/^Mobile data monthly, day 1 · COMMITTED \$20\.00/);
        // Undo: it asks again; Not a bill: never asked again.
        await calm.scrollIntoViewIfNeeded();
        await calm.getByTestId("bill-said").getByRole("button", { name: "Undo" }).click();
        await expect(calm.getByTestId("bill-ask").count()).resolves.toBe(1);
        if ((await check.getAttribute("aria-expanded")) !== "true") await check.click();
        await calm.getByTestId("bill-ask").getByRole("button", { name: "Not a bill" }).click();
        await expect(calm.getByTestId("bill-said").innerText().then(flat)).resolves.toBe("Mobile data stays a one-off. It won't be asked again. Undo");
        await expect(calm.getByTestId("bill-ask").count()).resolves.toBe(0);
        await expect(check.innerText().then(flat)).resolves.toBe("Check 2 things ⌃");
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    }, 120_000);
  });
}
