import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 146 (asks review step 3, owner 2026-12-31 "Start step 3"): in the Timeline story, two or more empty days,
 * weeks or months in a row read as one line; tap it to open them, tap again to fold. Synthetic demo, 3 Mar 2027.
 */
const navOf = (page: Page, phone: boolean) => page.getByTestId(phone ? "bar-r1" : "nav-r1");
const flat = (t: string) => t.replace(/\s+/g, " ").trim();

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: Empty weeks and months in the Timeline fold into one line I can open", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      try {
        await page.clock.setFixedTime(new Date("2027-03-03T15:10:00"));
        await page.goto(baseURL() + "/?layout=r1");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
        await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
        await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });

        await navOf(page, phone).getByRole("link", { name: "Timeline", exact: true }).click();
        const story = page.getByTestId("tl-story");
        await story.waitFor();

        for (const [scale, unit, total, title] of [["Year", "months", 12, "2027"], ["Month", "weeks", 5, "March 2027"]] as const) {
          await story.getByRole("tab", { name: scale, exact: true }).click();
          await expect.poll(() => story.getByTestId("story-title").innerText()).toBe(title);
          const folds = story.getByTestId("story-fold");
          const chapters = story.getByTestId("story-chapter");
          await folds.first().waitFor();
          // Each fold names its dates and how many it holds, and nothing is lost: shown + folded = the whole period.
          const texts = (await folds.allInnerTexts()).map(flat);
          for (const t of texts) expect(t).toMatch(new RegExp(`^\\w{3} \\d{1,2} – \\w{3} \\d{1,2} ([2-9]|1[0-2]) ${unit}, nothing planned Open ›$`));
          const folded = texts.reduce((s, t) => s + Number(t.match(new RegExp(`(\\d+) ${unit}`))![1]), 0);
          const shown = await chapters.count();
          expect(shown + folded).toBe(total);
          // No two empty chapters in a row are left unfolded.
          const caps = await story.locator("[data-testid=story-chapter], [data-testid=story-fold]").evaluateAll((els) => els.map((e) => e.getAttribute("data-testid") === "story-fold" ? "fold" : (e.querySelector(".chapter-cap")?.textContent ?? "")));
          for (let k = 1; k < caps.length; k++) expect(/nothing planned/i.test(caps[k - 1]!) && !/Under way/.test(caps[k - 1]!) && /nothing planned/i.test(caps[k]!) && !/Under way/.test(caps[k]!)).toBe(false);
          // Tap to open: the folded chapters come back under the line; tap again to fold.
          const first = folds.first();
          const n = Number(texts[0]!.match(new RegExp(`(\\d+) ${unit}`))![1]);
          await first.getByRole("button").click();
          await expect(first.getByRole("button").getAttribute("aria-expanded")).resolves.toBe("true");
          await expect(flat(await first.innerText())).toMatch(/Fold ⌃$/);
          await expect(chapters.count()).resolves.toBe(shown + n);
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/fold146-${device}-${scale.toLowerCase()}.png`, fullPage: true });
          await first.getByRole("button").click();
          await expect(chapters.count()).resolves.toBe(shown);
        }
        // Rollback: "Show every line" turns folding off on this device, and it stays off after a reload.
        await story.getByTestId("story-fold-toggle").click();
        await expect(story.getByTestId("story-fold").count()).resolves.toBe(0);
        await expect(story.getByTestId("story-chapter").count()).resolves.toBe(5);
        await expect(story.getByTestId("story-fold-toggle").innerText()).resolves.toBe("Fold empty runs into one line");
        expect(await page.evaluate(() => localStorage.getItem("north.story.fold"))).toBe("off");
        await story.getByTestId("story-fold-toggle").click();
        await story.getByTestId("story-fold").first().waitFor();
        // The day stays a window per line: nothing folds there.
        await story.getByRole("tab", { name: "Day", exact: true }).click();
        await expect.poll(() => story.getByTestId("story-title").innerText()).toBe("Today");
        await expect(story.getByTestId("story-fold").count()).resolves.toBe(0);
        if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    }, 120_000);
  });
}
