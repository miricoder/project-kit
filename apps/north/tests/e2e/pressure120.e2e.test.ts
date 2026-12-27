import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors, yesStarted } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Owner 2026-12-27 (slice 120, PBI 37, design A): the Timeline story shows how busy each day was and how much got done under
 * it, by the hour, week, month and year; tapping a day says what happened. Synthetic demo workspace, clock fixed at 2027-03-03.
 */
const TODAY = "2027-03-03";
const nav = (page: Page) => page.locator('nav[aria-label="Primary"]:visible');
const openPlan = async (page: Page) => {
  await nav(page).getByRole("link", { name: "Plan" }).click();
  const tab = page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" });
  if ((await tab.getAttribute("aria-pressed")) !== "true") await tab.click();
  await page.getByTestId("view-windows").waitFor();
};
const at = async (page: Page, t: string) => {
  await page.clock.setFixedTime(new Date(`${TODAY}T${t}:00`));
  await nav(page).getByRole("link", { name: "Compass" }).click();
  await openPlan(page);
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
};
const startAt = async (page: Page, start: string, minutes: string, title: string) => {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByTestId("start-window").click();
  const st = page.getByTestId("start-sheet");
  await st.getByTestId("start-time").fill(start);
  await st.getByLabel("Or minutes").fill(minutes);
  await st.getByTestId("start-title").fill(title);
  await st.getByTestId("start-go").click();
};
const win = (page: Page, t: string) => page.locator(`[data-testid="window-row"][data-title="${t}"]`);
const addTo = async (page: Page, t: string, plan: string) => {
  await win(page, t).getByRole("button", { name: `Add a plan to ${t}` }).click();
  const f = page.getByRole("form", { name: "Add a plan" });
  await f.getByLabel("New plan").fill(plan);
  await f.getByRole("button", { name: "Add", exact: true }).click();
};
const row = (page: Page, t: string, plan: string) => win(page, t).getByTestId("win-plan").filter({ hasText: plan });
const complete = async (page: Page, t: string, plan: string, go: string, done: string) => {
  await at(page, go);
  await row(page, t, plan).getByTestId("row-clock-in").click();
  await at(page, done);
  await row(page, t, plan).getByTestId("row-complete").click();
  await yesStarted(page);
};
const scale = async (page: Page, s: string) => {
  await page.getByRole("tablist", { name: "Story scale" }).getByRole("tab", { name: s }).click();
  await page.getByTestId("story-pressure").getByTestId(s === "Day" ? "pressure-hour" : s === "Year" ? "pressure-month" : "pressure-cell").first().waitFor();
};

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: The pressure calendar shows busy time and what got done, by hour, week, month and year", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e))); (page as Page & { errors: string[] }).errors = errors;
      await page.clock.setFixedTime(new Date(`${TODAY}T08:00:00`));
      await page.goto(baseURL() + "/");
      await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
      await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
      await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
      await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
      await openPlan(page);
      // A 4-hour window with three plans, and a 1-hour window with one.
      await startAt(page, "09:00", "240", "Deep");
      for (const p of ["Deep one", "Deep two", "Deep three"]) await addTo(page, "Deep", p);
      await startAt(page, "14:00", "60", "Light");
      await addTo(page, "Light", "Light one");
      await complete(page, "Deep", "Deep one", "09:30", "10:00");
      await complete(page, "Light", "Light one", "14:00", "14:30");
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Timeline" }).click();
      const pr = page.getByTestId("story-pressure");
      // Day: busy by the hour.
      await scale(page, "Day");
      await expect.poll(() => pr.getByTestId("pressure-hour").count()).toBe(24);
      const mins = await pr.getByTestId("pressure-hour").evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-min"))));
      expect(mins.slice(9, 15)).toEqual([60, 60, 60, 60, 0, 60]);
      const dayText = await pr.getByTestId("pressure-day").innerText();
      expect(dayText).toMatch(/Wed 3 Mar/);
      expect(dayText).toMatch(/5 h\s*planned in 2 windows/);
      expect(dayText).toMatch(/50%\s*done · 2 of 4 plans/);
      // Week: seven days, today picked; tap another day to see it.
      await scale(page, "Week");
      await expect.poll(() => pr.getByTestId("pressure-cell").count()).toBe(7);
      await expect(pr.locator('[data-testid="pressure-cell"][data-date="2027-03-03"]').getAttribute("aria-pressed")).resolves.toBe("true");
      await expect(pr.locator('[data-testid="pressure-cell"][data-date="2027-03-03"]').getAttribute("data-heat")).resolves.toBe("4");
      await expect(pr.getByTestId("pressure-summary").innerText()).resolves.toMatch(/Busiest: Wed 3 Mar, 5 h, 50% done\./);
      if (SHOTS) await page.waitForTimeout(600), await pr.screenshot({ path: `${SHOTS}/pressure120-week-${device}.png` });
      await pr.locator('[data-testid="pressure-cell"][data-date="2027-03-01"]').click();
      await expect(pr.getByTestId("pressure-day").innerText()).resolves.toMatch(/^Mon 1 Mar/);
      // Month: every day of March; Year: twelve months, and a month opens its calendar.
      await scale(page, "Month");
      await expect.poll(() => pr.getByTestId("pressure-cell").count()).toBe(31);
      if (SHOTS) await page.waitForTimeout(600), await pr.screenshot({ path: `${SHOTS}/pressure120-month-${device}.png` });
      await scale(page, "Year");
      await expect.poll(() => pr.getByTestId("pressure-month").count()).toBe(12);
      await pr.getByRole("button", { name: "Open Mar" }).click();
      await pr.getByTestId("pressure-cell").first().waitFor();
      await expect.poll(() => pr.getByTestId("pressure-cell").count()).toBe(31);
      await expect.poll(() => page.getByTestId("story-title").innerText()).toBe("March 2027");
      expect(pageErrors(page)).toEqual([]);
      await ctx.close();
    });
  });
}
