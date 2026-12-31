import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 148 (PBI 53, asks review step 5): with no past stays NORTH shows "—", not 90, and offers "Add them" or the
 * count from a border stamp. A border count is kept, NORTH counts from it and says when your stays differ.
 * The band's dates carry years. Empty workspace on 10 Jan 2027; synthetic past stays only.
 */
const navOf = (page: Page, phone: boolean) => page.getByTestId(phone ? "bar-r1" : "nav-r1");
const tab = (page: Page, phone: boolean, name: string) => navOf(page, phone).getByRole("link", { name, exact: true }).click();
const text = (page: Page, id: string) => page.getByTestId(id).first().innerText().then((t) => t.replace(/\s+/g, " ").trim());
const trips = async (page: Page, phone: boolean) => {
  if (phone) { await tab(page, phone, "More"); await page.getByTestId("more-sheet").getByTestId("more-trips").click(); }
  else await tab(page, phone, "Trips");
  await page.getByTestId("plan-trips").waitFor();
};

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: Unknown past shows a dash, a border count is used and checked, and dates can be tried with a buffer", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      try {
        await page.clock.setFixedTime(new Date("2027-01-10T08:00:00"));
        await page.goto(baseURL() + "/?layout=r1");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: /start an empty workspace/i }).click();
        await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
        await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });

        // No past stays: a dash, not 90, in Trips and on Timeline.
        await trips(page, phone);
        const card = page.getByTestId("schengen-card");
        await expect(card.getByTestId("sch-unknown-left").innerText()).resolves.toBe("—");
        await expect(card.getByTestId("sch-left").count()).resolves.toBe(0);
        await expect(card.getByTestId("sch-unknown").innerText()).resolves.toContain("Your past stays aren't in NORTH yet");
        if (SHOTS) await card.screenshot({ path: `${SHOTS}/count148-unknown-${device}.png` });
        await tab(page, phone, "Timeline");
        await expect(page.getByTestId("tl-schengen").getByTestId("sch-unknown-left").innerText()).resolves.toBe("—");

        // "Not in the area in the last 180 days" is a count of 0 today: 90 left. It can be removed.
        await page.getByTestId("tl-schengen").getByTestId("sch-none").click();
        await expect(page.getByTestId("tl-schengen").count()).resolves.toBe(0);
        await trips(page, phone);
        await expect(text(page, "sch-used")).resolves.toBe("0 of 90 used");
        await expect(card.getByTestId("sch-count-check").locator("span").innerText()).resolves.toBe("Border count 0 on Jan 10, 2027 matches your stays.");
        await card.getByTestId("sch-count-remove").click();
        await card.getByTestId("sch-unknown").waitFor();

        // Add them: opens Money › Import. Two synthetic past stays: 1–20 Aug and 5 Oct – 25 Nov 2026 (72 days).
        await card.getByTestId("sch-add-stays").click();
        await page.locator("#imp-h").waitFor();
        const { NORTH_TEMPLATE_HEADER } = await import("@north/domain");
        const csv = [NORTH_TEMPLATE_HEADER, "schengen,2026-08-01,2026-08-20,Summer visit,,,,,,,schengen,,", "schengen,2026-10-05,2026-11-25,Autumn visit,,,,,,,schengen,,"].join("\n") + "\n";
        await page.getByLabel("Choose a file to import").setInputFiles({ name: "north.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
        await page.getByRole("button", { name: /approve import/i }).click();
        await page.getByTestId("import-undo").waitFor();
        await trips(page, phone);
        await expect(text(page, "sch-used")).resolves.toBe("72 of 90 used");

        // A border officer said 69 on 25 Nov: NORTH counts from 69 and says your stays give 3 more.
        await card.getByTestId("sch-count-open").click();
        await card.getByTestId("sch-count-used").fill("69");
        await card.getByTestId("sch-count-date").fill("2026-11-25");
        await card.getByTestId("sch-count-save").click();
        await expect(text(page, "sch-count-saved")).resolves.toBe("Saved: 69 used on Nov 25, 2026. Undo");
        await expect(text(page, "sch-count-check")).resolves.toBe("Your stays give 72 on Nov 25, 2026, 3 more than the border count (69). NORTH counts from 69. Check your past stays.");
        await expect(text(page, "sch-used")).resolves.toBe("69 of 90 used");
        await expect(text(page, "sch-left")).resolves.toBe("21 days left");
        if (SHOTS) await card.screenshot({ path: `${SHOTS}/count148-count-${device}.png` });

        // Timeline: the same count, with years on the band.
        await tab(page, phone, "Timeline");
        await expect(text(page, "tl-schengen-left")).resolves.toBe("21 days left today");
        await expect(text(page, "tl-schengen-from")).resolves.toBe("Jul 15, 2026");
        await expect(text(page, "tl-schengen-to")).resolves.toBe("Jul 9, 2027");
        await expect(page.getByTestId("tl-schengen-runs").locator("span").allInnerTexts()).resolves.toEqual(["Aug 4 – Aug 20, 2026 · 17 days", "Oct 5 – Nov 25, 2026 · 52 days"]);
        if (SHOTS) await page.getByTestId("tl-schengen").screenshot({ path: `${SHOTS}/count148-band-${device}.png` });

        // Undo puts the count back to your own stays; nothing else changed.
        await trips(page, phone);
        await card.getByTestId("sch-count-open").waitFor();
        await expect(card.getByTestId("sch-count-check").count()).resolves.toBe(1);
        await card.getByTestId("sch-count-remove").click();
        await expect(text(page, "sch-used")).resolves.toBe("72 of 90 used");
        await expect(card.getByTestId("sch-count-check").count()).resolves.toBe(0);

        // Try dates (nothing saved): 20 Jan – 10 Mar goes past 88 (2 spare) on 25 Feb; the first 50 days that fit start 26 Feb.
        await card.getByTestId("sch-try").click();
        const sheet = page.getByTestId("try-dates");
        await expect(sheet.getByTestId("try-buffer-2").getAttribute("aria-checked")).resolves.toBe("true");
        await sheet.getByTestId("try-from").fill("2027-01-20");
        await sheet.getByTestId("try-to").fill("2027-03-10");
        await expect(text(page, "try-result")).resolves.toBe("Past 88 from Feb 25, 2027 50 days fit and keep 2 spare from Feb 26, 2027 to Apr 16, 2027.");
        await expect(text(page, "try-leave-by")).resolves.toBe("Feb 24, 2027");
        await sheet.getByTestId("try-use-fit").click();
        await expect(text(page, "try-result")).resolves.toBe("✓ Fits with 2 spare 50 days · day 88 of 90 on Apr 16, 2027 · 0 spare at the busiest");
        if (SHOTS) await sheet.screenshot({ path: `${SHOTS}/count148-try-${device}.png` });
        await sheet.getByTestId("try-buffer-3").click();
        await expect(text(page, "try-result")).resolves.toMatch(/^Past 87 from Apr 2, 2027 /);
        await page.keyboard.press("Escape");
        await page.getByTestId("try-dates").waitFor({ state: "detached" });
        await expect(text(page, "sch-used")).resolves.toBe("72 of 90 used");

        // Timeline shows the next full 90 and opens Try dates too; the 3-day buffer is remembered on this device.
        await tab(page, phone, "Timeline");
        await expect(text(page, "tl-schengen-full")).resolves.toBe("Next full 90 from Feb 24, 2027");
        await page.getByTestId("tl-schengen-try").click();
        await expect(page.getByTestId("try-buffer-3").getAttribute("aria-checked")).resolves.toBe("true");
        await expect(text(page, "try-nothing-saved")).resolves.toMatch(/^Nothing is saved\. Your past stays don't change\./);
        await page.keyboard.press("Escape");
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    }, 180_000);
  });
}
