import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 129 (PBI 40.4 and 40.6, deck slide 24): Money shows trip costs, Timeline a band, a trip goal its
 * days; past travel in a CSV shows what it does to your days in the preview, and the import can be undone.
 * Synthetic demo on 1 Apr 2027: 25 days in Dec 2026, a booked trip 27 Apr – 11 May, an optional one 6–13 Jul.
 */
const navOf = (page: Page, phone: boolean) => page.getByTestId(phone ? "bar-r1" : "nav-r1");
const tab = (page: Page, phone: boolean, name: string) => navOf(page, phone).getByRole("link", { name, exact: true }).click();
const text = (page: Page, id: string) => page.getByTestId(id).first().innerText().then((t) => t.replace(/\s+/g, " ").trim());
const texts = (page: Page, id: string) => page.getByTestId(id).allInnerTexts().then((a) => a.map((t) => t.replace(/\s+/g, " ").trim()));

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: Schengen days show in Money, Timeline and a trip goal, and past travel from a CSV can be previewed and undone", async () => {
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

        // Money: each trip in the area ahead, its days, the days left after it and its cost.
        await tab(page, phone, "Money");
        const card = page.getByTestId("money-schengen");
        await card.scrollIntoViewIfNeeded();
        await expect(card.getByRole("heading").innerText()).resolves.toMatch(/^2 trips · \$[\d,]+$/);
        const rows = await texts(page, "money-schengen-trip");
        expect(rows).toHaveLength(2);
        expect(rows[0]).toMatch(/^Synthport conference Apr 27 – May 11 · 15 days · 50 left after \$[\d,]+$/);
        expect(rows[1]).toMatch(/^Optional mountain week OPTIONAL Jul 6 – Jul 13 · 8 days · 67 left after \$[\d,]+$/);
        if (SHOTS) await card.screenshot({ path: `${SHOTS}/schengen129-money-${device}.png` });
        // Slice 148: Try dates opens from Money too.
        await card.getByTestId("money-schengen-try").click();
        await page.getByTestId("try-dates").waitFor();
        await page.keyboard.press("Escape");

        // Money → Goals with a cost: the race in Synthport shows its days.
        await page.getByTestId("money-goals").locator("summary").click();
        const race = page.locator('[data-testid="goal-card"][data-name="Synthetic City 10K race"]');
        await expect(race.getByTestId("goal-schengen").innerText()).resolves.toBe("3 Schengen days, 47 left");
        await expect(page.locator('[data-testid="goal-card"][data-name="Maybe: sample marathon"]').getByTestId("goal-schengen").count()).resolves.toBe(0);

        // Timeline: a band of the days in the area, past and planned.
        await tab(page, phone, "Timeline");
        await page.getByTestId("tl-schengen").waitFor();
        await expect(text(page, "tl-schengen-left")).resolves.toBe("65 days left today");
        await expect(text(page, "tl-schengen-low")).resolves.toBe("· lowest 50 on May 11");
        await expect(page.getByTestId("tl-schengen-runs").locator("span").allInnerTexts()).resolves.toEqual(
          ["Dec 2 – Dec 26, 2026 · 25 days", "Apr 27 – May 11, 2027 · 15 days planned", "Jul 6 – Jul 13, 2027 · 8 days planned"]);
        if (SHOTS) await page.getByTestId("tl-schengen").screenshot({ path: `${SHOTS}/schengen129-timeline-${device}.png` });

        // Past travel from a CSV: the preview says what it does to today's days; Undo puts everything back.
        // Two past visits, synthetic: 1–10 Oct 2026 (4–10 Oct are inside the last 180 days) and 1–10 Feb 2027.
        const { NORTH_TEMPLATE_HEADER } = await import("@north/domain");
        const csv = [NORTH_TEMPLATE_HEADER, "schengen,2026-10-01,2026-10-10,Past visit,,,,,,,schengen,,", "schengen,2027-02-01,2027-02-10,Winter visit,,,,,,,schengen,,"].join("\n") + "\n";
        await tab(page, phone, "Money");
        await page.getByTestId("money-hub").getByRole("tab", { name: "Import" }).click();
        await page.getByLabel("Choose a file to import").setInputFiles({ name: "north.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
        await expect(text(page, "template-schengen")).resolves.toBe("Schengen: 20 days in the area added · today 65 → 48 days left of 90");
        if (SHOTS) await page.getByTestId("template-preview").screenshot({ path: `${SHOTS}/schengen129-import-${device}.png` });
        await page.getByRole("button", { name: /approve import/i }).click();
        await page.getByTestId("import-undo").waitFor();
        await tab(page, phone, "Timeline");
        await expect(text(page, "tl-schengen-left")).resolves.toBe("48 days left today");
        await tab(page, phone, "Money");
        await page.getByTestId("money-hub").getByRole("tab", { name: "Import" }).click();
        await page.getByTestId("import-undo").click();
        await expect(text(page, "import-done")).resolves.toBe("Import undone: your data is back as it was.");
        await tab(page, phone, "Timeline");
        await expect(text(page, "tl-schengen-left")).resolves.toBe("65 days left today");
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    }, 180_000);
  });
}
