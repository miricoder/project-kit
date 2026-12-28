import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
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
const tileText = (card: ReturnType<Page["getByTestId"]>, id: string) => card.getByTestId(id).innerText().then((t) => t.replace(/\s*\n\s*/g, " | "));

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: The Schengen card shows days left, the planned exit, the latest exit and the next entry", async () => {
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

        // Outside the area, a booked visit in 26 days: Today shows one line under the glance row, and it opens the card.
        const line = page.getByTestId("schengen-line");
        await expect(line.innerText().then((t) => t.replace(/\s+/g, " ").trim())).resolves.toBe("Schengen visit in 26 days · 50 days left after it ›");
        await line.click();
        const sheet = page.getByRole("dialog", { name: "Schengen" });
        const card = sheet.getByTestId("schengen-card");
        await expect(card.getByTestId("sch-left").innerText().then((t) => t.replace(/\s+/g, " "))).resolves.toBe("65 days left");
        await expect(card.getByTestId("sch-used").innerText()).resolves.toBe("25 of 90 used");
        await expect(tileText(card, "sch-upcoming")).resolves.toBe("NEXT VISIT | Apr 27 – May 11 | 50 days left after it");
        await expect(tileText(card, "sch-next")).resolves.toBe("NEXT 30-DAY STAY FROM | Apr 1, 2027 | from today");
        await expect(card.getByText(/^Planning aid, not legal advice/).count()).resolves.toBe(1);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/schengen126-today-${device}.png` });
        // Closed with its ✕ (on the live site a sync prompt can open on top, and Escape would close that one first).
        await sheet.getByRole("button", { name: "Close" }).click();
        await sheet.waitFor({ state: "hidden" });

        // In Trips the card sits at the top. Add a stay you are on now: 20 Mar, leaving 5 Apr.
        await trips(page, phone);
        const tripsCard = page.getByTestId("plan-trips").getByTestId("schengen-card");
        await expect(tripsCard.getByTestId("sch-used").innerText()).resolves.toBe("25 of 90 used");
        const form = page.getByRole("form", { name: "Add past Schengen stay" });
        await form.getByLabel("Entered").fill("2027-03-20");
        await form.getByLabel("Left").fill("2027-04-05");
        await form.getByRole("button", { name: "Add stay" }).click();
        await expect.poll(() => tripsCard.getByTestId("sch-used").innerText()).toBe("38 of 90 used");
        await expect(tripsCard.getByTestId("sch-left").innerText().then((t) => t.replace(/\s+/g, " "))).resolves.toBe("52 days left");
        await expect(tripsCard.getByTestId("sch-since").innerText()).resolves.toBe("In the Schengen area since Mar 20");
        await expect(tileText(tripsCard, "sch-exit")).resolves.toBe("YOUR LAST DAY IN | Apr 5 | 48 days left after it");
        await expect(tileText(tripsCard, "sch-latest")).resolves.toBe("LATEST EXIT FOR THIS STAY | May 23, 2027 | day 90 if you stay on");
        await expect(tileText(tripsCard, "sch-next")).resolves.toBe("NEXT 30-DAY STAY FROM | Apr 6, 2027 | after you leave on Apr 5");
        await expect(tripsCard.getByTestId("sch-upcoming").count()).resolves.toBe(0);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/schengen126-trips-${device}.png`, fullPage: true });
        // No sideways scroll on the phone.
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

        // Back on Today the line follows: in the area, leaving 5 Apr.
        await tab(page, phone, "Today"); await page.getByTestId("view-windows").waitFor();
        await expect(line.innerText().then((t) => t.replace(/\s+/g, " ").trim())).resolves.toBe("Schengen 52 days left · leaving Apr 5 ›");

        // Without any stay near or now, Today shows no Schengen line (the card stays in Trips).
        await trips(page, phone);
        await page.getByRole("button", { name: "Remove stay from 2027-03-20" }).click();
        await page.clock.setFixedTime(new Date("2027-09-01T08:00:00"));
        await tab(page, phone, "Goals"); await page.getByTestId("view-mygoals").waitFor();
        await tab(page, phone, "Today"); await page.getByTestId("view-windows").waitFor();
        await page.getByTestId("glance-row").waitFor();
        await expect(line.count()).resolves.toBe(0);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    });
  });
}
