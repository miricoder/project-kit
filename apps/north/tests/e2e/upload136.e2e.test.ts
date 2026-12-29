import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 136 (PBI 39.1, deck slide 22 "Upload your history"): four steps from a file to your year. Pick a file,
 * What we found, N need a look (the same bill twice in a month; a stay with no country), Your year is ready with
 * Open my year and Undo import. Side by side on a computer. Synthetic demo and a synthetic file only.
 */
const navOf = (page: Page, phone: boolean) => page.getByTestId(phone ? "bar-r1" : "nav-r1");
const tab = (page: Page, phone: boolean, name: string) => navOf(page, phone).getByRole("link", { name, exact: true }).click();
const flat = (t: string) => t.replace(/\s+/g, " ").trim();

const CSV = (header: string) => [header,
  "transaction,2026-05-02,,Gym,-40.00,Demo Checking,,fitness,,,,,",
  "transaction,2026-05-28,,Gym,-40.00,Demo Checking,,fitness,,,,,",
  "transaction,2026-05-10,,Example Grocer,-60.00,Demo Checking,,groceries,,,,,",
  "flight,2026-06-01,,Home → Sample Town,200.00,Demo Checking,,travel,,Summer trip,,no,",
  "stay,2026-06-01,2026-06-05,Sample Town,90.00,Demo Checking,,lodging,,Summer trip,,no,",
].join("\n") + "\n";

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: I upload my history in four steps and my year is ready", async () => {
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
        await tab(page, phone, "Money");
        await page.getByTestId("money-hub").getByRole("tab", { name: "Import" }).click();
        const steps = page.getByTestId("upload-steps");
        const step = (n: number) => page.getByTestId(`upload-step-${n}`);

        // Step 1: pick a file. On a phone only this step shows; on a computer all four, side by side.
        await expect(step(1).innerText().then(flat)).resolves.toBe(`STEP 1 Pick a file Tap to choose a CSV or drop it here Stays encrypted on this ${phone ? "phone" : "computer"}. Template i shows the columns.`);
        await expect(step(4).isVisible()).resolves.toBe(!phone);
        if (!phone) {
          const [a, b] = [await step(1).boundingBox(), await step(4).boundingBox()];
          expect(Math.abs(a!.y - b!.y)).toBeLessThan(2);
          expect(b!.x).toBeGreaterThan(a!.x + a!.width);
        }
        await step(1).getByTestId("tip-open").click();
        await expect(page.getByTestId("tip-pop").innerText()).resolves.toMatch(/^The NORTH template's columns: type, date, end_date, description, amount/);
        await page.keyboard.press("Escape");
        if (SHOTS) await steps.screenshot({ path: `${SHOTS}/upload136-pick-${device}.png` });

        const { NORTH_TEMPLATE_HEADER } = await import("@north/domain");
        await page.getByLabel("Choose a file to import").setInputFiles({ name: "history.csv", mimeType: "text/csv", buffer: Buffer.from(CSV(NORTH_TEMPLATE_HEADER)) });

        // Step 2: what we found, by the deck's names.
        await expect(page.getByTestId("upload-found").innerText().then(flat)).resolves.toBe("Accounts 0 Bills and income 0 Flights 1 Stays 1 Schengen stays 0 Spending lines 3");
        // Step 3: two need a look.
        await expect(page.getByTestId("upload-look-h").innerText()).resolves.toBe("2 need a look");
        const look = page.getByTestId("upload-look");
        await expect(look.nth(0).innerText().then(flat)).resolves.toBe('"Gym" twice in May. Same bill? Keep one Both');
        await expect(look.nth(1).innerText().then(flat)).resolves.toBe("Stay with no country. Sample Town · 2026-06-01 Where was it? Pick country");
        if (SHOTS) await steps.screenshot({ path: `${SHOTS}/upload136-look-${device}.png` });
        await look.nth(0).getByRole("button", { name: "Keep one" }).click();
        await expect(page.getByTestId("upload-look-h").innerText()).resolves.toBe("1 needs a look");
        await expect(page.getByTestId("upload-found").innerText().then(flat)).resolves.toMatch(/Spending lines 2$/);
        await look.nth(0).getByRole("button", { name: "Pick country" }).click();
        await page.getByTestId("upload-country").selectOption("Portugal");
        await expect(page.getByTestId("upload-look-h").innerText()).resolves.toBe("Nothing needs a look.");
        await expect(page.getByTestId("template-schengen").innerText()).resolves.toMatch(/^Schengen: 5 days in the area added/);

        // Step 4: approve; the year is ready, with Open my year and Undo import.
        await page.getByRole("button", { name: /approve import/i }).click();
        const year = page.getByTestId("upload-year");
        // The same figures as Your year: the demo's own trips plus the summer trip from the file.
        await expect(year.innerText().then(flat)).resolves.toBe("May 2026 – Apr 2027 −$20,441 2 trips kept apart Open my year Undo import");
        await expect(page.getByTestId("yr-line").innerText().then(flat)).resolves.toMatch(/^\$20,441 more out than in · trips kept apart: 2 trips/);
        await expect(step(2).isVisible()).resolves.toBe(!phone);
        if (SHOTS) await steps.screenshot({ path: `${SHOTS}/upload136-year-${device}.png` });
        await year.getByRole("button", { name: "Open my year" }).click();
        await expect.poll(() => page.getByTestId("your-year").evaluate((el) => { const r = el.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; })).toBe(true);
        await year.getByRole("button", { name: "Undo import" }).click();
        await expect(page.getByTestId("import-done").innerText()).resolves.toBe("Import undone: your data is back as it was.");
        await expect(page.getByTestId("upload-year").count()).resolves.toBe(0);

        // Every control at least 44 px; nothing wider than a small phone.
        for (const b of await steps.locator("button, select, label.drop").all()) {
          if (!(await b.isVisible())) continue;
          const r = await b.boundingBox();
          expect(Math.min(r!.width, r!.height), await b.innerText()).toBeGreaterThanOrEqual(44);
        }
        if (phone) for (const w of [320, 360]) {
          await page.setViewportSize({ width: w, height: 800 });
          await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
        }
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    }, 120_000);
  });
}
