import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, yesStarted } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Owner 2026-12-27 (slice 123, PBI 36): adding to a window lists the goals that need time today; a goal asks "How many
 * minutes for this goal?" and shows its share of the 1%, the finish date at that pace and the fit in the window. After ✓
 * the real worked minutes count, past the plan too. Synthetic demo, clock fixed.
 */
const TODAY = "2027-03-03";
const navOf = (page: Page, phone: boolean) => page.getByTestId(phone ? "bar-r1" : "nav-r1");
const tab = (page: Page, phone: boolean, name: string) => navOf(page, phone).getByRole("link", { name, exact: true }).click();
const at = async (page: Page, phone: boolean, t: string) => {
  await page.clock.setFixedTime(new Date(`${TODAY}T${t}:00`));
  await tab(page, phone, "Goals"); await page.getByTestId("view-mygoals").waitFor();
  await tab(page, phone, "Today"); await page.getByTestId("view-windows").waitFor();
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
};
const win = (page: Page) => page.locator('[data-testid="window-row"][data-title="230"]');

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: Adding a goal to a window asks how many minutes, and the real worked minutes count after ✓", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      try {
        await page.clock.setFixedTime(new Date(`${TODAY}T08:00:00`));
        await page.goto(baseURL() + "/?layout=r1");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
        await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
        await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });
        await tab(page, phone, "Goals");
        await page.getByTestId("view-mygoals").getByTestId("goal-add").click();
        const f = page.getByTestId("effort-add");
        await f.getByLabel("Goal", { exact: true }).fill("Quantum Computing");
        await f.getByLabel("Finish by (optional)").fill("2027-06-27");
        await f.getByLabel("Target hours (optional)").fill("120");
        await f.getByRole("button", { name: "Add", exact: true }).click();
        await f.waitFor({ state: "detached" });

        await at(page, phone, "11:30");
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.getByTestId("start-window").click();
        const st = page.getByTestId("start-sheet");
        await st.getByTestId("start-time").fill("11:30");
        await st.getByLabel("Or minutes").fill("180");
        await st.getByTestId("start-title").fill("230");
        await st.getByTestId("start-go").click();

        // + Plan on 230 lists the goals that need time today.
        await win(page).getByRole("button", { name: "Add a plan to 230" }).click();
        const list = page.getByTestId("goals-for-window");
        const q = list.locator('[data-testid="gfw-goal"][data-name="Quantum Computing"]');
        await expect(q.innerText()).resolves.toMatch(/Quantum Computing\s*1% today: 1 h 12 min · 0 min so far/);
        await q.click();
        const sh = page.getByTestId("goal-minutes");
        await sh.getByText("How many minutes for this goal?").waitFor();
        await expect(sh.getByRole("group", { name: "Minutes" }).getByRole("button").allInnerTexts()).resolves.toEqual(["15", "72 · your 1%", "30", "45", "60", "Other"]);
        const pv = sh.getByTestId("goal-minutes-preview");
        await expect(pv.getByRole("listitem").allInnerTexts()).resolves.toEqual([
          "30 min is 42% of today’s 1% (1 h 12 min).", "At 30 min a day you finish Thu 28 Oct, 123 days after Sun 27 Jun.", "Fits in 230: 3 h free after your other plans."]);
        await sh.getByRole("button", { name: "72 · your 1%" }).click();
        await expect(pv.getByRole("listitem").allInnerTexts()).resolves.toEqual([
          "1 h 12 min is 100% of today’s 1% (1 h 12 min).", "At 1 h 12 min a day you finish Thu 10 Jun, 17 days before Sun 27 Jun.", "Fits in 230: 3 h free after your other plans."]);
        await sh.getByRole("button", { name: "Other" }).click();
        await sh.getByLabel("Other minutes").fill("200");
        await expect(pv.getByRole("listitem").nth(2).innerText()).resolves.toBe("230 has 3 h free after your other plans: this runs 20 min over.");
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/goals123-minutes-${device}.png` });
        await sh.getByRole("button", { name: "30", exact: true }).click();
        await sh.getByTestId("goal-minutes-add").click();
        await expect(page.getByTestId("windows-msg").innerText()).resolves.toBe("Quantum Computing: 30 min added to 230.");

        // The plan is in 230, linked to the goal; worked 11:30–12:01, all 31 minutes count.
        const row = win(page).getByTestId("win-plan").filter({ hasText: "Quantum Computing" });
        await expect(row.count()).resolves.toBe(1);
        await row.getByTestId("row-clock-in").click();
        await at(page, phone, "12:01");
        await row.getByTestId("row-complete").click();
        await yesStarted(page);
        await expect(page.getByTestId("windows-msg").innerText()).resolves.toMatch(/Quantum Computing: worked 31 min \(planned 30 min\)\. All 31 count\. 43% of today’s 1% · goal now 31 min of 120 h \(0%\)\.$/);
        await tab(page, phone, "Goals");
        await expect(page.getByTestId("view-mygoals").locator('[data-testid="goal-card"][data-name="Quantum Computing"]').getByTestId("goal-progress").innerText()).resolves.toBe("31 min of 120 h");
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    }, 240_000);
  });
}
