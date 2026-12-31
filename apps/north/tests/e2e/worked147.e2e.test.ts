import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 147 (asks review step 4, owner 2026-12-31 "Start step 4"): a window under way for 10 minutes with nothing
 * timing asks "Working on …?", and Timeline shows planned and worked side by side. Synthetic demo only.
 */
const nav = (page: Page) => page.locator('nav[aria-label="Primary"]:visible');
const mode = async (page: Page, m: "Windows" | "Timeline") => {
  await nav(page).getByRole("link", { name: "Plan" }).click();
  const tab = page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: m });
  if ((await tab.getAttribute("aria-pressed")) !== "true") await tab.click();
  await page.getByTestId(m === "Windows" ? "view-windows" : "tl-story").waitFor();
};
const at = async (page: Page, stamp: string) => {
  await page.clock.setFixedTime(new Date(`${stamp}:00`));
  await nav(page).getByRole("link", { name: "Compass" }).click();
  await mode(page, "Windows");
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
};

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: A window under way with nothing timing asks what I am working on, and Timeline shows planned and worked", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      try {
        await page.clock.setFixedTime(new Date("2027-03-03T21:00:00"));
        await page.goto(baseURL() + "/");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
        await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
        await mode(page, "Windows");
        await page.getByTestId("start-window").click();
        await page.getByLabel("Or minutes").fill("60");
        await page.getByTestId("start-go").click();
        const f = page.getByRole("form", { name: "Add a plan" });
        const row = (t: string) => page.getByTestId("win-plan").filter({ hasText: t });
        await at(page, "2027-03-03T21:05");
        await f.getByLabel("New plan").fill("Read paper"); await f.getByRole("button", { name: "Add", exact: true }).click();
        await f.getByLabel("New plan").fill("Write notes"); await f.getByRole("button", { name: "Add", exact: true }).click();
        const ask = page.getByTestId("start-nudge");

        // Under 10 minutes: no question yet.
        await at(page, "2027-03-03T21:09");
        await expect(ask.count()).resolves.toBe(0);
        // 12 minutes in and nothing timing: it asks, with the window's start.
        await at(page, "2027-03-03T21:12");
        await ask.waitFor();
        expect((await ask.innerText()).replace(/\s+/g, " ")).toMatch(/Working on .*\? .* started at 21:00 and nothing is timing\./);
        await expect(ask.getByTestId("start-nudge-at").innerText()).resolves.toBe("Started at 21:00");
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/147-${device}-ask.png`, fullPage: true });
        await ask.getByTestId("start-nudge-plan").selectOption({ label: "Write notes" });
        await ask.getByTestId("start-nudge-at").click();
        await expect(page.getByTestId("windows-msg").innerText()).resolves.toBe("Write notes: clocked in from 21:00, 12 min so far. ⏸ or ✓ when you stop.");
        await expect(ask.count()).resolves.toBe(0);
        // Done at 21:40: the usual sheet; keep 21:00–21:40.
        await at(page, "2027-03-03T21:40");
        await row("Write notes").getByTestId("row-complete").click();
        const sheet = page.getByRole("dialog", { name: "When did you start and end?" });
        await sheet.getByTestId("start-keep").click();
        // Answered for this window: nothing asks again, though Read paper is still open.
        await at(page, "2027-03-03T21:45");
        await expect(ask.count()).resolves.toBe(0);

        // Timeline: planned and worked side by side, the guessed start marked as set by me.
        await mode(page, "Timeline");
        const worked = page.getByTestId("story-worked");
        await expect(worked.getByTestId("story-worked-min").innerText()).resolves.toBe("Worked 40 min");
        await expect(worked.getByTestId("story-planned").innerText()).resolves.toMatch(/^Planned \d/);
        await expect(worked.innerText()).resolves.toMatch(/0 min timed with ▶ · 40 min set by you/);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/147-${device}-worked.png`, fullPage: true });

        // A later window: Not yet hides the question for that window, on this device, after leaving and coming back.
        await at(page, "2027-03-03T22:30");
        await page.getByTestId("start-window").click();
        await page.getByTestId("start-go").click();
        await at(page, "2027-03-03T22:31");
        await f.getByLabel("New plan").fill("Plan tomorrow"); await f.getByRole("button", { name: "Add", exact: true }).click();
        await at(page, "2027-03-03T22:42");
        await ask.waitFor();
        expect((await ask.innerText()).replace(/\s+/g, " ")).toMatch(/started at 22:30 and nothing is timing\./);
        await ask.getByTestId("start-nudge-no").click();
        await expect(ask.count()).resolves.toBe(0);
        await at(page, "2027-03-03T22:50");
        await expect(ask.count()).resolves.toBe(0);
        if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    }, 150_000);
  });
}
