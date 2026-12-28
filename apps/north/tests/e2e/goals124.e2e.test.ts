import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, yesStarted } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Owner 2026-12-28 (slice 124, PBI 36 tasks 36.7 to 36.10, recommended options approved): each goal chip on Today has
 * "▶ Do it now" (what is left of today's 1%, started at once in the running window or in a new one) and "Plan it" (the
 * next free slot, with Undo); the Goals tab's Plan it does the same. The first day missed in a week keeps the streak as its
 * pause day. The goal page says "Met N of M days" and what those days really moved. Synthetic demo, clock fixed:
 * Monday 1 March 2027 to Wednesday 3 March 2027.
 */
const navOf = (page: Page, phone: boolean) => page.getByTestId(phone ? "bar-r1" : "nav-r1");
const tab = (page: Page, phone: boolean, name: string) => navOf(page, phone).getByRole("link", { name, exact: true }).click();
const at = async (page: Page, phone: boolean, stamp: string) => {
  await page.clock.setFixedTime(new Date(`${stamp}:00`));
  await tab(page, phone, "Goals"); await page.getByTestId("view-mygoals").waitFor();
  await tab(page, phone, "Today"); await page.getByTestId("view-windows").waitFor();
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
};
/** The goal's chip, in the 1% today sheet the glance row's tile opens (slice 125). */
const chip = async (page: Page) => {
  const one = page.getByRole("dialog", { name: "1% today" });
  if (!(await one.isVisible())) { await page.getByTestId("glance-row").getByTestId("glance-one").click(); await one.waitFor(); }
  return one.getByTestId("goal-strip").locator('[data-testid="goal-chip"][data-name="Quantum Computing"]');
};
const win = (page: Page, title: string) => page.locator(`[data-testid="window-row"][data-title="${title}"]`);
const undo = (page: Page) => page.getByTestId("goal-undo");
const card = (page: Page) => page.getByTestId("view-mygoals").locator('[data-testid="goal-card"][data-name="Quantum Computing"]');
/** Complete the goal's plan in a window (its ✓, then "yes, I started then"). */
const complete = async (page: Page, title: string) => {
  const row = win(page, title).getByTestId("win-plan").filter({ hasText: "Quantum Computing" });
  await row.getByTestId("row-complete").click();
  await yesStarted(page);
};

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: Do it now and Plan it start or plan today's 1%, the pause day keeps the streak, and the goal page says what the days moved", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      try {
        await page.clock.setFixedTime(new Date("2027-03-01T08:00:00"));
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

        // Goals tab: Plan it on a goal with no window yet puts its 1% in the next free slot; Undo takes it back.
        const nw = page.getByTestId("view-mygoals").locator('[data-testid="goal-nowindow"][data-name="Quantum Computing"]');
        await nw.getByRole("button", { name: "Plan it" }).click();
        await expect(page.getByTestId("goals-msg").innerText()).resolves.toMatch(/^Planned: 1 h 12 min at \d\d:\d\d (in .+, )?today\b/);
        await page.getByTestId("goals-undo").click();
        await expect(page.getByTestId("goals-msg").innerText()).resolves.toBe("Quantum Computing is not planned: your day is back as it was.");
        await nw.waitFor();

        // Monday 11:30, no window running: "▶ Start a 72 min window" starts one, named after the goal, clocked in.
        await at(page, phone, "2027-03-01T11:30");
        await expect((await chip(page)).innerText()).resolves.toMatch(/today 0 min\/1 h 12 min · 1 h 12 min to go/);
        await (await chip(page)).getByRole("button", { name: "Do it now: 1 h 12 min for Quantum Computing" }).click();
        await expect(undo(page).innerText()).resolves.toMatch(/^Quantum Computing: a 1 h 12 min window started at 11:30, until 12:42\. ✓ when you stop: every minute counts\./);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/goals124-donow-${device}.png` });
        await at(page, phone, "2027-03-01T12:45");
        await complete(page, "Quantum Computing");

        // Tuesday: nothing done (the week's pause day). Wednesday morning: Plan it, then Undo.
        await at(page, phone, "2027-03-03T09:00");
        const before = await page.getByTestId("win-plan").filter({ hasText: "Quantum Computing" }).count();
        await (await chip(page)).getByRole("button", { name: "Plan it: 1 h 12 min for Quantum Computing" }).click();
        await expect(undo(page).innerText()).resolves.toMatch(/^Planned: 1 h 12 min at \d\d:\d\d/);
        await expect(page.getByTestId("win-plan").filter({ hasText: "Quantum Computing" }).count()).resolves.toBe(before + 1);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/goals124-planit-${device}.png` });
        await undo(page).getByRole("button", { name: "Undo" }).click();
        await expect(page.getByTestId("windows-msg").innerText()).resolves.toBe("Quantum Computing is not planned: your day is back as it was.");
        await expect(page.getByTestId("win-plan").filter({ hasText: "Quantum Computing" }).count()).resolves.toBe(before);

        // Wednesday 11:30, window 230 running: "▶ Do it now" adds 72 min to 230 and starts it.
        await at(page, phone, "2027-03-03T11:30");
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.getByTestId("start-window").click();
        const st = page.getByTestId("start-sheet");
        await st.getByTestId("start-time").fill("11:30");
        await st.getByLabel("Or minutes").fill("180");
        await st.getByTestId("start-title").fill("230");
        await st.getByTestId("start-go").click();
        await st.waitFor({ state: "detached" });
        await (await chip(page)).getByRole("button", { name: "Do it now: 1 h 12 min for Quantum Computing" }).click();
        await expect(undo(page).innerText()).resolves.toMatch(/^Quantum Computing: 1 h 12 min started in 230\. ✓ when you stop: every minute counts\./);
        await expect(win(page, "230").getByTestId("win-plan").filter({ hasText: "Quantum Computing" }).count()).resolves.toBe(1);
        await at(page, phone, "2027-03-03T12:45");
        await complete(page, "230");

        // Goals tab: Tuesday kept the streak as its pause day.
        await tab(page, phone, "Goals");
        await expect(card(page).getByTestId("goal-progress").innerText()).resolves.toBe("2 h 30 min of 120 h · 2-day streak");
        await expect(card(page).getByTestId("goal-pause").innerText()).resolves.toBe("Tue 2 Mar was your pause day");
        await expect(card(page).locator(".gbar.pause").count()).resolves.toBe(1);
        // The goal page: met 2 of 3 days, and what they moved.
        await card(page).getByRole("button", { name: "Open Quantum Computing" }).click();
        const mv = page.getByTestId("goal-moved");
        await expect(mv.getByTestId("goal-moved-line").innerText()).resolves.toBe("Met 2 of 3 days");
        await expect(mv.getByTestId("goal-moved-detail").innerText()).resolves.toBe("· those 3 days moved you 2.1% of the way: 2 h 30 min of 120 h");
        await expect(mv.getByTestId("goal-streak").innerText()).resolves.toBe("2-day streak · Tue 2 Mar was your pause day");
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/goals124-page-${device}.png`, fullPage: true });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    }, 300_000);
  });
}
