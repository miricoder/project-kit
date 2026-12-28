import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, yesStarted } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Owner 2026-12-27 (slice 121, PBI 35): Goals is a tab of its own. Each goal is a card with its ring, target, status by the
 * 1% rule, the last time it was worked on in Today and how the last 14 days went. Synthetic demo workspace, clock fixed.
 */
const TODAY = "2027-03-03";
const navOf = (page: Page, phone: boolean) => page.getByTestId(phone ? "bar-r1" : "nav-r1");
const tab = (page: Page, phone: boolean, name: string) => navOf(page, phone).getByRole("link", { name, exact: true }).click();
/** The app reads the clock when a screen is drawn: set it, then open Today again. */
const at = async (page: Page, phone: boolean, t: string) => {
  await page.clock.setFixedTime(new Date(`${TODAY}T${t}:00`));
  await tab(page, phone, "Goals"); await page.getByTestId("view-mygoals").waitFor();
  await tab(page, phone, "Today"); await page.getByTestId("view-windows").waitFor();
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
};

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: The Goals tab lists each goal with its target, status, last session and last 14 days", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e))); (page as Page & { errors: string[] }).errors = errors;
      try {
        await page.clock.setFixedTime(new Date(`${TODAY}T08:00:00`));
        await page.goto(baseURL() + "/?layout=r1");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
        await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
        await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });

        // Goals sits in the bar (phone) and the side list (desktop).
        await tab(page, phone, "Goals");
        const view = page.getByTestId("view-mygoals");
        await view.waitFor();
        await expect.poll(() => navOf(page, phone).getByRole("link", { name: "Goals", exact: true }).getAttribute("aria-current")).toBe("page");
        await view.getByTestId("goals-empty").waitFor();
        const add = async (name: string, by?: string, hours?: string) => {
          await view.getByTestId("goal-add").click();
          const f = page.getByTestId("effort-add");
          await f.getByLabel("Goal", { exact: true }).fill(name);
          if (by) await f.getByLabel("Finish by (optional)").fill(by);
          if (hours) await f.getByLabel("Target hours (optional)").fill(hours);
          await f.getByRole("button", { name: "Add", exact: true }).click();
          await f.waitFor({ state: "detached" });
        };
        await add("Quantum Computing", "2027-06-27", "120");
        await add("Learn to sail");
        // Neither has a plan in a window yet.
        const nw = view.getByTestId("goals-nowindow");
        await expect(nw.getByTestId("goal-nowindow").allInnerTexts()).resolves.toEqual([
          expect.stringMatching(/Quantum Computing\s*120 h by Sun 27 Jun 2027\s*Plan it/),
          expect.stringMatching(/Learn to sail\s*no target yet\s*Set target/),
        ]);

        // Today: a window 230 with a plan that counts toward the goal, worked 11:30–12:01.
        await at(page, phone, "11:30");
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.getByTestId("start-window").click();
        const st = page.getByTestId("start-sheet");
        await st.getByTestId("start-time").fill("11:30");
        await st.getByLabel("Or minutes").fill("180");
        await st.getByTestId("start-title").fill("230");
        await st.getByTestId("start-go").click();
        const win = page.locator('[data-testid="window-row"][data-title="230"]');
        await win.getByRole("button", { name: "Add a plan to 230" }).click();
        const f = page.getByRole("form", { name: "Add a plan" });
        await f.getByLabel("New plan").fill("Qubits chapter 1");
        await f.getByRole("button", { name: "Add", exact: true }).click();
        const row = win.getByTestId("win-plan").filter({ hasText: "Qubits chapter 1" });
        await row.locator(".win-plan-main").click();
        const edit = page.getByRole("dialog").getByRole("button", { name: "Edit", exact: true });
        if (await edit.waitFor({ timeout: 3_000 }).then(() => true, () => false)) await edit.click();
        const sheet = page.getByRole("dialog");
        await sheet.getByTestId("plan-goal").selectOption({ label: "Quantum Computing" });
        await sheet.getByRole("button", { name: "Save", exact: true }).click();
        await sheet.waitFor({ state: "detached" });
        await row.getByTestId("row-clock-in").click();
        await at(page, phone, "12:01");
        await row.getByTestId("row-complete").click();
        await yesStarted(page);

        // Back on Goals: the work shows on the goal's card.
        await tab(page, phone, "Goals");
        await view.waitFor();
        const card = view.locator('[data-testid="goal-card"][data-name="Quantum Computing"]');
        await expect(card.getByTestId("goal-status").innerText()).resolves.toBe("On pace");
        await expect(card.getByTestId("goal-ring").textContent()).resolves.toBe("0.4%");
        await expect(card.getByTestId("goal-target").innerText()).resolves.toBe("120 h by Sun 27 Jun 2027");
        await expect(card.getByTestId("goal-progress").innerText()).resolves.toBe("31 min of 120 h");
        await expect(card.getByTestId("goal-last").innerText()).resolves.toBe("Today 11:30–12:01 in 230 · +31 min");
        await expect(card.getByTestId("goal-today").innerText()).resolves.toBe("43% of today’s 1%");
        const bars = await card.locator(".gbar").evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-min"))));
        expect(bars).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 31]);
        await expect(view.getByTestId("goals-week-min").innerText()).resolves.toBe("31 min");
        await expect(view.getByTestId("goals-days-met").innerText()).resolves.toBe("0 of 7");
        await expect(view.getByTestId("goals-on-pace").innerText()).resolves.toBe("1 of 1");
        await expect(nw.getByTestId("goal-nowindow").allInnerTexts()).resolves.toEqual([expect.stringMatching(/^Learn to sail/)]);
        if (SHOTS) await page.waitForTimeout(400), await page.screenshot({ path: `${SHOTS}/goals121-list-${device}.png`, fullPage: true });

        // Filters: Done holds none yet; tapping a goal opens it to set its target.
        await view.getByTestId("goals-filter-done").click();
        await expect(view.getByText("None here.").count()).resolves.toBe(1);
        await view.getByTestId("goals-filter-done").click();
        await nw.getByRole("button", { name: "Set target" }).click();
        await page.getByTestId("goal-sheet").getByRole("button", { name: "Set it myself" }).click();
        await page.getByTestId("goal-sheet").getByLabel("Target effort (hours)").fill("40");
        await page.getByTestId("goal-sheet").getByRole("button", { name: "Save target" }).click();
        await page.keyboard.press("Escape");
        await expect(nw.getByTestId("goal-nowindow").innerText()).resolves.toMatch(/Learn to sail\s*40 h\s*Plan it/);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    }, 180_000);
  });
}
