import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, yesStarted } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Owner 2026-12-27/28 (slice 122, PBI 36): one goal's page. Real worked minutes count, past the 1% too; Done when sets the
 * target in hours or as a span kept at so many minutes a day; the goal keeps its own action items. Synthetic demo, clock fixed.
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
async function goalPlan(page: Page, phone: boolean, text: string, from: string, to: string) {
  await win(page).getByRole("button", { name: "Add a plan to 230" }).click();
  const f = page.getByRole("form", { name: "Add a plan" });
  await f.getByLabel("New plan").fill(text);
  await f.getByRole("button", { name: "Add", exact: true }).click();
  const row = win(page).getByTestId("win-plan").filter({ hasText: text });
  await row.locator(".win-plan-main").click();
  const edit = page.getByRole("dialog").getByRole("button", { name: "Edit", exact: true });
  if (await edit.waitFor({ timeout: 3_000 }).then(() => true, () => false)) await edit.click();
  const sheet = page.getByRole("dialog");
  await sheet.getByTestId("plan-goal").selectOption({ label: "Quantum Computing" });
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await sheet.waitFor({ state: "detached" });
  await at(page, phone, from);
  await row.getByTestId("row-clock-in").click();
  await at(page, phone, to);
  await row.getByTestId("row-complete").click();
  await yesStarted(page);
}

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: A goal's page counts real worked minutes past the 1%, and Done when and action items change it", async () => {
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
        const view = page.getByTestId("view-mygoals");
        await view.getByTestId("goal-add").click();
        const f = page.getByTestId("effort-add");
        await f.getByLabel("Goal", { exact: true }).fill("Quantum Computing");
        await f.getByLabel("Finish by (optional)").fill("2027-06-27");
        await f.getByLabel("Target hours (optional)").fill("120");
        await f.getByRole("button", { name: "Add", exact: true }).click();
        await f.waitFor({ state: "detached" });

        // A window 230 with two plans for the goal: 31 min, then 1 h 35 min (more than the day's 1% of 1 h 12 min).
        await at(page, phone, "11:30");
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.getByTestId("start-window").click();
        const st = page.getByTestId("start-sheet");
        await st.getByTestId("start-time").fill("11:30");
        await st.getByLabel("Or minutes").fill("180");
        await st.getByTestId("start-title").fill("230");
        await st.getByTestId("start-go").click();
        await goalPlan(page, phone, "Qubits chapter 1", "11:30", "12:01");
        await goalPlan(page, phone, "Grover worked example", "12:05", "13:40");

        await tab(page, phone, "Goals");
        await view.locator('[data-testid="goal-card"][data-name="Quantum Computing"]').getByRole("button", { name: "Open Quantum Computing" }).click();
        const pg = page.getByTestId("goal-page");
        await expect(pg.getByTestId("goal-page-target").innerText()).resolves.toBe("Target: 120 h by Sun 27 Jun 2027");
        const tiles = await pg.getByTestId("goal-page-tiles").innerText();
        expect(tiles).toMatch(/2 h 6 min\s*done · 117.9 h to go/);
        expect(tiles).toMatch(/1 h 12 min\s*your 1% a day · 1 h 1 min keeps 27 Jun/);
        expect(tiles).toMatch(/18 min\s*a day, last 7 days/);
        expect(tiles).toMatch(/30 Mar 2028\s*finish at this pace, 277 days late/);
        await pg.getByTestId("goal-chart").waitFor();
        // Every real minute counts, latest first, past the 1% too.
        const rows = await pg.getByTestId("goal-session").allInnerTexts();
        expect(rows).toEqual([
          expect.stringMatching(/Today 12:05–13:40\s*\+1 h 35 min\s*Window 230 · Grover worked example[\s\S]*132% · 23 min past the 1% counted/),
          expect.stringMatching(/Today 11:30–12:01\s*\+31 min\s*Window 230 · Qubits chapter 1[\s\S]*43% of the day's 1%/),
        ]);
        await expect(pg.getByTestId("goal-done-note").innerText()).resolves.toBe("1% a day is 1% of the 120 h: 1 h 12 min. Every minute you work on it counts, past the 1% too.");
        if (SHOTS) await page.waitForTimeout(400), await page.screenshot({ path: `${SHOTS}/goals122-page-${device}.png`, fullPage: true });

        // Action items of its own.
        const acts = pg.getByTestId("goal-actions");
        for (const t of ["Qubits and gates, chapter 1–3", "Build a 2-qubit circuit"]) { await acts.getByLabel("New action item").fill(t); await acts.getByRole("button", { name: "Add", exact: true }).click(); }
        await acts.getByRole("checkbox", { name: "Qubits and gates, chapter 1–3" }).check();
        await expect(acts.getByRole("heading").innerText()).resolves.toMatch(/Action items\s*1 of 2 done/);

        // Done when: keep at it 365 days, 15 min a day. The day is met by those minutes, not by 1%.
        const dw = pg.getByTestId("goal-done-when");
        await dw.getByRole("button", { name: "Days", exact: true }).click();
        await dw.getByLabel("Days", { exact: true }).fill("365");
        await dw.getByLabel("Minutes a day").fill("15");
        await expect(dw.getByTestId("goal-done-note").innerText()).resolves.toBe("Met each day by 15 min. Every minute you work on it counts.");
        await dw.getByRole("button", { name: "Save target" }).click();
        await expect.poll(() => pg.getByTestId("goal-page-target").innerText()).toBe("Target: 365 days of 15 min a day");
        await expect(pg.getByTestId("goal-page-tiles").innerText()).resolves.toMatch(/1 of 365\s*days met · 2 h 6 min done/);
        // A bad entry changes nothing.
        await dw.getByLabel("Minutes a day").fill("0");
        await dw.getByRole("button", { name: "Save target" }).click();
        await expect(dw.getByRole("alert").innerText()).resolves.toBe("Minutes a day must be between 1 and 1440. Nothing was changed.");
        await expect(pg.getByTestId("goal-page-target").innerText()).resolves.toBe("Target: 365 days of 15 min a day");
        await expect(acts.getByRole("heading").innerText()).resolves.toMatch(/1 of 2 done/);

        // The list reads the same goal.
        if (phone) await page.getByTestId("goal-back").click();
        const card = view.locator('[data-testid="goal-card"][data-name="Quantum Computing"]');
        await expect(card.getByTestId("goal-target").innerText()).resolves.toBe("365 days of 15 min a day");
        await expect(card.getByTestId("goal-progress").innerText()).resolves.toBe("1 of 365 days");
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    }, 240_000);
  });
}
