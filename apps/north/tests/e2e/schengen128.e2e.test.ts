import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 128 (PBI 40.5, owner-approved 2026-12-28): while you are in the Schengen area, Today asks "Still there?"
 * 1 month, 1 week and 2 days before the stay ends. Leaving as planned answers it; Staying longer offers +2 days,
 * +1 week, +1 month or a date, checks the new last day against the 90/180 rule, and moves the stay's end.
 * Synthetic demo: a past stay of 25 days (Dec 2026) and a booked conference trip from 27 Apr to 11 May 2027.
 */
const navOf = (page: Page, phone: boolean) => page.getByTestId(phone ? "bar-r1" : "nav-r1");
const tab = (page: Page, phone: boolean, name: string) => navOf(page, phone).getByRole("link", { name, exact: true }).click();
const day = async (page: Page, phone: boolean, at: string) => {
  await page.clock.setFixedTime(new Date(at));
  await tab(page, phone, "Goals"); await page.getByTestId("view-mygoals").waitFor();
  await tab(page, phone, "Today"); await page.getByTestId("view-windows").waitFor();
};
const text = (page: Page, id: string) => page.getByTestId(id).innerText().then((t) => t.replace(/\s+/g, " ").trim());

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: Today asks Still there? before a Schengen stay ends, and staying longer is checked and moves the stay", async () => {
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
        // Not in the area yet: no question.
        await expect(page.getByTestId("stay-ask").count()).resolves.toBe(0);

        // 4 May, a week before the last day.
        await day(page, phone, "2027-05-04T08:00:00");
        const ask = page.getByTestId("stay-ask");
        await ask.waitFor();
        await expect(ask.getByRole("heading").innerText()).resolves.toBe("Still there?");
        await expect(text(page, "stay-when")).resolves.toBe("Your Schengen stay in Synthport ends May 11 · in 7 days.");
        await expect(text(page, "schengen-line")).resolves.toBe("Schengen 57 days left · leaving May 11 ›");

        await ask.getByRole("button", { name: "Staying longer" }).click();
        const choices = ask.getByRole("group", { name: "Stay until" });
        await expect(choices.getByRole("button").allInnerTexts()).resolves.toEqual(["+2 days", "+1 week", "+1 month"]);
        await choices.getByRole("button", { name: "+1 week" }).click();
        await expect(text(page, "stay-check")).resolves.toBe("✓ Allowed · Day 47 of 90 on May 18");
        // A date that goes over says so with the last day you can stay, and offers that day.
        await ask.getByLabel("Pick a date").fill("2027-09-30");
        await expect(text(page, "stay-check")).resolves.toBe("Over 90 from Jul 26 · the last day you can stay is Jul 25.");
        await expect(ask.getByRole("button", { name: "Stay to Jul 25" }).count()).resolves.toBe(1);
        await expect(ask.getByRole("button", { name: "Stay to Sep 30" }).count()).resolves.toBe(0);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/schengen128-over-${device}.png` });
        await choices.getByRole("button", { name: "+1 week" }).click();
        await ask.getByRole("button", { name: "Stay to May 18" }).click();
        await expect(text(page, "stay-done")).resolves.toBe("Your last day in is now May 18. Undo");
        await expect(text(page, "schengen-line")).resolves.toBe("Schengen 57 days left · leaving May 18 ›");
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/schengen128-moved-${device}.png` });
        // Undo puts the old last day back, and the question with it.
        await page.getByTestId("stay-done").getByRole("button", { name: "Undo" }).click();
        await expect(text(page, "schengen-line")).resolves.toBe("Schengen 57 days left · leaving May 11 ›");
        await expect(text(page, "stay-when")).resolves.toBe("Your Schengen stay in Synthport ends May 11 · in 7 days.");

        // Leaving as planned answers this reminder; two days before, NORTH asks again.
        await ask.getByRole("button", { name: "Leaving as planned" }).click();
        await expect(text(page, "stay-done")).resolves.toBe("Leaving as planned on May 11. Undo");
        await day(page, phone, "2027-05-06T08:00:00");
        await expect(page.getByTestId("stay-ask").count()).resolves.toBe(0);
        await day(page, phone, "2027-05-09T08:00:00");
        await expect(text(page, "stay-when")).resolves.toBe("Your Schengen stay in Synthport ends May 11 · in 2 days.");
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/schengen128-ask-${device}.png` });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
        // After the stay, no question.
        await day(page, phone, "2027-05-12T08:00:00");
        await expect(page.getByTestId("stay-ask").count()).resolves.toBe(0);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    });
  });
}
