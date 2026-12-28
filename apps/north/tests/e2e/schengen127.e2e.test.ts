import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 127 (PBI 40, deck slide 25): Plan a visit from the Schengen card. The dates are checked as they change, and the
 * visit becomes a window for its days and a trip with its costs; Undo takes both away. Same synthetic demo and clock.
 *
 * Owner 2026-12-28 (slice 126, PBI 40, picks approved): the Schengen card lives in Trips; Today shows one line only while
 * you are in the Schengen area or a visit starts within 30 days, and it opens the card. Counted as the EU short-stay
 * calculator does. Synthetic demo (a past stay of 25 days, a booked conference trip in 26 days), clock fixed: 1 April 2027.
 */
const navOf = (page: Page, phone: boolean) => page.getByTestId(phone ? "bar-r1" : "nav-r1");
const tab = (page: Page, phone: boolean, name: string) => navOf(page, phone).getByRole("link", { name, exact: true }).click();
const trips = async (page: Page, phone: boolean) => {
  // Phone: More › Trips. Computer: Trips is in the sidebar.
  if (phone) { await tab(page, phone, "More"); await page.getByTestId("more-sheet").getByTestId("more-trips").click(); }
  else await tab(page, phone, "Trips");
  await page.getByTestId("plan-trips").waitFor();
};
const tileText = (card: Locator, id: string) => card.getByTestId(id).innerText().then((t) => t.replace(/\s*\n\s*/g, " | "));

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: A planned visit is checked against the 90/180 rule as its dates change", async () => {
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
        await trips(page, phone);
        const card = page.getByTestId("plan-trips").getByTestId("schengen-card");
        const tripCards = page.getByTestId("plan-trips").getByTestId("trip-total");
        await expect(tripCards.count()).resolves.toBe(3);

        const open = async () => { await card.getByRole("button", { name: "Plan a visit" }).click(); return page.getByRole("form", { name: "Plan a visit" }); };
        let f = await open();
        await f.getByLabel("Name").fill("Summer trip");
        await f.getByLabel("Where").fill("Lisbon, Portugal");
        // 92 days never fit: it says the first day over and the last day this entry allows.
        await f.getByLabel("Enter").fill("2027-06-01");
        await f.getByLabel("Leave").fill("2027-08-31");
        await expect(tileText(f, "visit-check")).resolves.toBe("Over 90 from Aug 15 | Entering Jun 1, the last day you can stay is Aug 14, 2027. No stay longer than 90 days fits.");
        await expect(f.getByTestId("visit-steps").getByText("Full 90 again").count()).resolves.toBe(0);
        // Change the dates and every line is worked out again.
        await f.getByLabel("Enter").fill("2027-06-13");
        await f.getByLabel("Leave").fill("2027-07-12");
        await expect(tileText(f, "visit-check")).resolves.toBe("✓ Allowed | Day 45 of 90 on Jul 12 · 30 days");
        await expect(f.getByTestId("visit-steps").locator("tr").allInnerTexts().then((r) => r.map((x) => x.replace(/\s+/g, " ").trim()))).resolves.toEqual([
          "Enter Jun 13, 2027", "Leave Jul 12, 2027", "Latest you could stay Aug 26, 2027", "Full 90 again Oct 12, 2027"]);
        await f.getByLabel("Entry fee").fill("20");
        await f.getByLabel("Flights").fill("640");
        await f.getByLabel("Stays").fill("1,450");
        await expect(f.getByTestId("visit-total").innerText()).resolves.toBe("Total $2,110.00 · stays 29 nights × $50.00");
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/schengen127-plan-${device}.png` });
        await f.getByRole("button", { name: "Add as window + trip" }).click();
        await f.waitFor({ state: "detached" });

        // Added: a trip with its costs and the entry fee, and the card counts the visit. Undo takes it all away.
        await expect(card.getByTestId("visit-added").innerText()).resolves.toContain("Added “Summer trip” as a window and a trip.");
        await expect(tripCards.count()).resolves.toBe(4);
        const summer = page.getByTestId("plan-trips").locator("article", { hasText: "Summer trip" });
        await expect(summer.getByTestId("trip-total").innerText()).resolves.toBe("$2,110.00 · 1 traveler");
        await expect(summer.getByTestId("trip-fee").innerText()).resolves.toBe("Jun 13 · Entry fee · $20.00");
        await expect(summer.innerText()).resolves.toContain("Lisbon (schengen) Jun 13–Jul 12 · $50.00/night");
        await card.getByTestId("visit-added").getByRole("button", { name: "Undo" }).click();
        await expect.poll(() => tripCards.count()).toBe(3);
        await expect(card.getByTestId("visit-added").count()).resolves.toBe(0);

        f = await open();
        await f.getByLabel("Name").fill("Summer trip");
        await f.getByLabel("Where").fill("Lisbon, Portugal");
        await f.getByLabel("Enter").fill("2027-06-13");
        await f.getByLabel("Leave").fill("2027-07-12");
        await f.getByLabel("Flights").fill("640");
        await f.getByRole("button", { name: "Add as window + trip" }).click();
        await f.waitFor({ state: "detached" });
        await expect(tripCards.count()).resolves.toBe(4);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/schengen127-added-${device}.png` });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

        // On 13 June the window is on Today and the Schengen line says when you leave: 13 Jul, as the demo mountain week (6 to 13 Jul) runs on from it.
        await page.clock.setFixedTime(new Date("2027-06-13T08:00:00"));
        await tab(page, phone, "Goals"); await page.getByTestId("view-mygoals").waitFor();
        await tab(page, phone, "Today"); await page.getByTestId("view-windows").waitFor();
        await expect(page.getByTestId("span-banners").innerText()).resolves.toContain("Summer trip");
        await expect(page.getByTestId("schengen-line").innerText().then((t) => t.replace(/\s+/g, " ").trim())).resolves.toMatch(/^Schengen \d+ days left · leaving Jul 13 ›$/);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    });
  });
}
