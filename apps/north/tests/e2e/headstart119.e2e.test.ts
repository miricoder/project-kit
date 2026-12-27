import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors, yesStarted } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Owner 2026-12-27 (slice 119, PBI 34): head starts are a habit worth keeping. After three head starts, free time before the next window says so, with my own figures. Synthetic demo workspace, clock fixed at 2027-03-03.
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

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: After three head starts, free time before the next window points to my record", async () => {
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
      // Three windows, each begun 10 minutes early and finished on time; a fourth later in the day.
      const runs = [["W1", "09:30", "09:20", "09:50"], ["W2", "11:30", "11:20", "11:50"], ["W3", "13:30", "13:20", "13:50"]] as const;
      for (const [t, s] of runs) { await startAt(page, s, "30", t); await addTo(page, t, `Task for ${t}`); }
      await startAt(page, "16:00", "60", "W4");
      await addTo(page, "W4", "Task for W4");
      for (const [t, , go, done] of runs) {
        const row = () => win(page, t).getByTestId("win-plan").filter({ hasText: `Task for ${t}` });
        // Two head starts are not yet a record: no nudge.
        await expect(page.getByTestId("headstart-nudge").count()).resolves.toBe(0);
        await at(page, go);
        await row().getByTestId("row-clock-in").click();
        await at(page, done);
        await row().getByTestId("row-complete").click();
        await yesStarted(page);
        await expect(win(page, t).getByTestId("headstart-band").innerText()).resolves.toMatch(/^Head start · \d\d:20–\d\d:30 · for W\d$/);
      }
      // 15:30: 30 free minutes before W4, and my own record.
      await at(page, "15:30");
      await expect(win(page, "W4").getByTestId("headstart-nudge").innerText()).resolves.toBe("30 min free before W4. With a head start you finished on time 3 of 3 times.");
      await expect(page.getByTestId("headstart-nudge").count()).resolves.toBe(1);
      if (SHOTS) await win(page, "W4").screenshot({ path: `${SHOTS}/headstart119-nudge-${device}.png` });
      // How I did counts them for today.
      await page.getByRole("tab", { name: "How I did" }).click();
      await expect(page.getByTestId("analysis-headstart").innerText()).resolves.toMatch(/^Windows: 3 head starts · on time 3 of 3 with one/);
      // Under 15 free minutes: no nudge.
      await at(page, "15:50");
      await expect(page.getByTestId("headstart-nudge").count()).resolves.toBe(0);
      // Timeline counts them too.
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Timeline" }).click();
      await expect(page.getByTestId("story-headstart").innerText()).resolves.toMatch(/^Windows today: 3 head starts · on time 3 of 3 with one/);
      expect(pageErrors(page)).toEqual([]);
      await ctx.close();
    });
  });
}
