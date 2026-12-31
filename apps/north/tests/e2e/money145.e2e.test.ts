import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 145 (asks review step 2, owner 2026-12-31 "Add 3 lines on top"): Money opens with Left today, Until payday
 * (tap for the sum) and Watch (tap for each thing, with what to do), above the slice 140 page, which is unchanged.
 * Each balance says how old it is. Synthetic demo, 1 Apr 2027.
 */
const navOf = (page: Page, phone: boolean) => page.getByTestId(phone ? "bar-r1" : "nav-r1");
const tab = (page: Page, phone: boolean, name: string) => navOf(page, phone).getByRole("link", { name, exact: true }).click();
const flat = (t: string) => t.replace(/\s+/g, " ").trim();
const dollars = (t: string) => Number(t.replace("−", "-").replace(/[$,]/g, ""));

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: Money opens with Left today, Until payday and Watch, each with where it came from", async () => {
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

        // GIVEN Demo Card is due on the 9th with nothing planned (set up on the previous Money page, as in slice 130).
        await tab(page, phone, "Money");
        const credit = page.getByTestId("money-cards").locator('[data-testid="card-line"][data-name="Demo Card"]');
        await credit.getByRole("button", { name: "Set up Demo Card" }).click();
        const setup = page.getByRole("dialog", { name: /Demo Card · credit card/ });
        await setup.getByLabel("Statement balance").fill("860");
        await setup.getByLabel("Due day of the month").fill("9");
        await setup.getByRole("button", { name: "Save card" }).click();
        await page.getByRole("button", { name: "Back to the new Money view" }).click();

        // The three lines come first, above the span switch; the slice 140 page is still under them.
        const top = page.getByTestId("mv-top");
        await top.waitFor();
        const order = await page.getByTestId("money-view").evaluate((el) => [...el.querySelectorAll("[data-testid]")].map((e) => e.getAttribute("data-testid")));
        expect(order.indexOf("mv-top")).toBeLessThan(order.indexOf("mv-span-day"));
        for (const id of ["mv-hero", "mv-where", "mv-coming", "mv-have"]) await expect(page.getByTestId(id).count()).resolves.toBe(1);

        // Left today: no limit is "—", never $0, and asks for one.
        await expect(page.getByTestId("mv-q-today-v").innerText()).resolves.toBe("—");
        await expect(page.getByTestId("mv-q-today-src").innerText()).resolves.toBe("No daily limit set. Set a daily limit");
        await page.getByTestId("mv-q-today-src").getByRole("button", { name: "Set a daily limit" }).click();
        await page.getByTestId("budget-limit-amount").fill("60");
        await page.getByTestId("budget-limit-save").click();
        await page.getByTestId("mv-add").click();
        await page.getByTestId("expense-text").fill("Lunch");
        await page.getByTestId("expense-amount").fill("18.50");
        await page.getByTestId("expense-save").click();
        await page.getByTestId("expense-save").waitFor({ state: "detached" });
        await expect(page.getByTestId("mv-q-today-v").innerText()).resolves.toBe("$41.50");
        await expect(page.getByTestId("mv-q-today-src").innerText()).resolves.toBe("of $60 limit · Lunch $18.50 so far");
        // It answers for today whatever span is picked below.
        await page.getByTestId("mv-span-year").click();
        await expect(page.getByTestId("mv-q-today-v").innerText()).resolves.toBe("$41.50");
        await page.getByTestId("mv-span-day").click();

        // Until payday: cash as of its date less each bill due before payday; tap for the sum, which adds up.
        const payday = page.getByTestId("mv-q-payday");
        await expect(flat(await payday.innerText())).toMatch(/^Until (payday|month end), \w{3} \w{3} \d{1,2} \$[\d,]+ checking and cash (as of|balances from) \w{3} \d{1,2}.*, minus .* due · tap to see the sum$/);
        const left = dollars(await page.getByTestId("mv-q-payday-v").innerText());
        await payday.click();
        const sum = page.getByTestId("mv-sum");
        const rows = await sum.locator("li").evaluateAll((els) => els.map((e) => [e.querySelector("span")?.textContent ?? "", e.querySelector("b.num")?.textContent ?? ""]));
        const parts = (rows as Array<[string, string]>).filter(([t, n]) => n && !/^Left/.test(t)).map(([t, n]) => ({ t, n: Number(n.replace("−", "-").replace(/[$,]/g, "")) }));
        expect(parts.find((p) => p.t.startsWith("Demo Checking, as of "))).toBeTruthy();
        // Whole dollars, each line rounded on its own, so the lines can differ from the total by at most $1 a line.
        expect(Math.abs(parts.reduce((s, p) => s + p.n, 0) - left)).toBeLessThanOrEqual(parts.length);
        await expect(flat(await sum.innerText())).toMatch(new RegExp(`Left \\$${left.toLocaleString("en-US")} Is \\$[\\d,]+ still right\\? Update balance$`));
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/money145-${device}-sum.png` });
        await payday.click();
        await expect(sum.count()).resolves.toBe(0);

        // Watch: the card due with nothing planned, with a one-tap plan and an undo.
        await expect(page.getByTestId("mv-q-watch-v").innerText()).resolves.toBe("1");
        await expect(page.getByTestId("mv-q-watch-src").innerText()).resolves.toBe("Demo Card due Fri Apr 9, nothing planned");
        await page.getByTestId("mv-q-watch").click();
        await page.getByTestId("mv-watch").getByRole("button", { name: "Plan $860.00 on Wed Apr 7?" }).click();
        await expect(flat(await page.getByTestId("mv-top-said").innerText())).toBe("Planned: $860.00 to Demo Card on Wed Apr 7. Undo");
        await expect(page.getByTestId("mv-q-watch-v").innerText()).resolves.toBe("0");
        // Payday (the demo pay on the 5th) comes before Apr 7, so the payment is not taken from what's left until payday.
        await expect(page.getByTestId("mv-q-payday").innerText().then(flat)).resolves.toMatch(/^Until payday, \w{3} Apr [2-6] /);
        await payday.click();
        await expect(flat(await page.getByTestId("mv-sum").innerText())).not.toContain("Demo Card payment");
        await expect(page.getByTestId("mv-q-payday-v").innerText().then(dollars)).resolves.toBe(left);
        await page.getByTestId("mv-top-said").getByRole("button", { name: "Undo" }).click();
        await expect(page.getByTestId("mv-q-watch-v").innerText()).resolves.toBe("1");
        await expect(page.getByTestId("mv-q-payday-v").innerText().then(dollars)).resolves.toBe(left);

        // Each balance says how old it is.
        await expect(page.getByTestId("mv-asof").innerText()).resolves.toMatch(/^Balances as of: Demo Checking \w{3} \d{1,2} · .*Demo Card \w{3} \d{1,2}/);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/money145-${device}.png`, fullPage: true });
        // Rollback: one tap hides the three lines on this device (kept after a reload), one tap brings them back.
        await page.getByTestId("mv-top-toggle").click();
        await expect(top.count()).resolves.toBe(0);
        await expect(page.getByTestId("mv-hero").count()).resolves.toBe(1);
        await expect(page.evaluate(() => localStorage.getItem("north.money.top"))).resolves.toBe("hidden");
        await page.getByTestId("mv-top-toggle").click();
        await expect(top.count()).resolves.toBe(1);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    }, 120_000);
  });
}
