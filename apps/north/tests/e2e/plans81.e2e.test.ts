import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);


const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };

/** Phone- or desktop-sized demo workspace on Plan → Windows at Wednesday 3 March 2027, 15:10. */
async function onDevice(phone: boolean) {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.clock.install({ time: new Date("2027-03-03T15:10:00") });
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  await (phone ? page.locator(".bottomnav").getByRole("link", { name: "Plan" }) : page.getByRole("link", { name: "Plan", exact: true }).first()).click();
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
  await page.getByTestId("view-windows").waitFor();
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
  return { page, errors, close: () => ctx.close() };
}
const top = (page: Page) => page.evaluate(() => window.scrollTo(0, 0));
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

/** Plan → Windows → New window → 2027 · March → the 10th → 6 days, with a name, where and a budget (slice 67 flow, from Plan ahead). */
async function makeWindow(page: Page) {
  await top(page);
  await page.getByTestId("plan-ahead-open").click(); await page.getByTestId("ahead-calendar").click();
  const nw = page.getByTestId("new-window");
  await nw.getByTestId("nw-month").filter({ hasText: "March" }).click();
  await nw.getByTestId("nw-day").filter({ hasText: /^10$/ }).click();
  await nw.getByTestId("nw-next").click();
  await nw.getByTestId("nw-count").fill("6");
  await expect(nw.getByTestId("nw-sum").innerText()).resolves.toMatch(/Wed, Mar 10 → Mon, Mar 15\s*6 days/);
  await nw.getByTestId("nw-name").fill("Hyrox Glasgow");
  await nw.getByTestId("nw-where").fill("Glasgow, United Kingdom");
  await nw.getByTestId("nw-budget").check();
  await (await mid(nw.getByTestId("nw-create"))).click();
  const wp = page.getByTestId("window-page");
  await wp.waitFor();
  return wp;
}
const addPlan = async (page: Page, text: string) => {
  const f = page.getByRole("form", { name: "Add a plan" });
  await (await mid(f.getByLabel("New plan"))).fill(text);
  await f.getByRole("button", { name: "Add", exact: true }).click();
};
/** A window from 15:00 to 16:00 with one plan.*/
async function meetingWindow(page: Page, text = "Eat") {
  await page.getByTestId("start-window").click();
  const st = page.getByTestId("start-sheet");
  await st.getByTestId("start-time").fill("15:00");
  await st.getByRole("button", { name: "1 h", exact: true }).click();
  await st.getByTestId("start-go").click();
  await addPlan(page, text);
  await top(page);
  return page.getByTestId("window-row").filter({ has: page.locator(".win-plan-main", { hasText: text }) });
}
const row = (page: Page, text: string) => page.getByTestId("win-plan").filter({ has: page.locator(".win-plan-main", { hasText: text }) });
const nav = async (page: Page, phone: boolean, to: string) => { await (phone ? page.locator(".bottomnav").getByRole("link", { name: to }) : page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: to })).click(); };

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`Costs on plans (slice 81) · ${dev}`, () => {
    it("Scenario: Add a cost to a plan in a window", async () => {
      const { page, errors, close } = await onDevice(phone);
      const win = await meetingWindow(page, "Eat");
      await addPlan(page, "Work");
      await top(page);
      // Every plan row has a $ button; tap it on Eat and log lunch.
      const eatCost = row(page, "Eat").getByTestId("row-cost");
      await expect(eatCost.innerText()).resolves.toBe("+$");
      await (await mid(eatCost)).click();
      const q = page.getByTestId("costs-quick");
      await expect(q.getByTestId("cost-kind").inputValue()).resolves.toBe("food");   // guessed from "Eat"
      await q.getByTestId("cost-what").fill("Lunch");
      await q.getByTestId("cost-amount").fill("14.50");
      await q.getByTestId("cost-save").click();
      await expect(q.getByTestId("cost-row").innerText()).resolves.toMatch(/Lunch\s*Food · Spent\s*\$14\.50/);
      await shot(page, `p81-cost-${dev}`);
      await page.keyboard.press("Escape");
      await q.waitFor({ state: "detached" });
      await expect(eatCost.innerText()).resolves.toBe("$14.50");
      // Work, from its sheet: $4.20 coffee, and $16 planned for Eat.
      await (await mid(row(page, "Work").locator(".win-plan-main"))).click();
      const sc = page.getByTestId("sheet-costs");
      await expect(sc.getByTestId("cost-kind").inputValue()).resolves.toBe("work");
      await sc.getByTestId("cost-what").fill("Coffee");
      await sc.getByTestId("cost-amount").fill("4.20");
      await sc.getByTestId("cost-save").click();
      await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
      await (await mid(row(page, "Eat").getByTestId("row-cost"))).click();
      await q.getByTestId("cost-planned").click();
      await q.getByTestId("cost-amount").fill("16");
      await q.getByTestId("cost-save").click();
      await expect(q.getByTestId("cost-sum").innerText()).resolves.toBe("$14.50 spent + $16.00 planned = $30.50");
      await page.keyboard.press("Escape");
      // The window shows its money: spent + still planned = total, and what makes it up.
      const wc = win.getByTestId("win-costs");
      await expect(wc.innerText()).resolves.toBe("💵 $18.70 spent + $16.00 planned = $34.70");
      await (await mid(wc)).click();
      const sheet = page.getByTestId("window-costs");
      await expect(sheet.getByTestId("window-costs-sum").innerText()).resolves.toBe("$18.70 spent + $16.00 planned = $34.70");
      await expect(sheet.getByTestId("window-cost-plan").allInnerTexts()).resolves.toEqual([expect.stringMatching(/Eat\s*Lunch, Food\s*\$14\.50 spent \+ \$16\.00 planned = \$30\.50/), expect.stringMatching(/Work\s*Coffee\s*\$4\.20 spent/)]);
      await shot(page, `p81-window-${dev}`);
      await page.keyboard.press("Escape");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Add a cost to a plan in a window · the priority dot never covers the row's buttons", async () => {
      // Owner screenshot 2026-12-18: on a phone the ● priority dot sat on top of the "$9.38" cost chip.
      const { page, errors, close } = await onDevice(phone);
      await meetingWindow(page, "Workout");
      await (await mid(page.getByTestId("win-plan").locator(".win-plan-main", { hasText: "Workout" }))).click();
      const sh = page.getByTestId("sheet-actions");
      await sh.getByTestId("action-add-text").fill("Warm up");
      await sh.getByTestId("action-add").click();
      await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
      await (await mid(row(page, "Workout").getByTestId("row-cost"))).click();
      const q = page.getByTestId("costs-quick");
      await q.getByTestId("cost-what").fill("Gym day pass");
      await q.getByTestId("cost-amount").fill("1234.38");
      await q.getByTestId("cost-save").click();
      await page.keyboard.press("Escape");
      const r = row(page, "Workout");
      if (await r.getByTestId("row-clock-in").count()) await r.getByTestId("row-clock-in").click();
      await r.getByTestId("row-complete").waitFor();
      await expect(r.getByTestId("row-cost").innerText()).resolves.toBe("$1,234.38");
      await mid(r);
      await shot(page, `p81-row-${dev}`);
      const boxes = await r.evaluate((li) => {
        const b = (e: Element) => { const x = e.getBoundingClientRect(); return { l: x.left, r: x.right, t: x.top, b: x.bottom }; };
        return { row: b(li), dot: b(li.querySelector(".prio-dot")!), main: b(li.querySelector(".win-plan-main")!), btns: [...li.querySelectorAll(".win-plan-acts > button")].map(b) };
      });
      const hit = (a: typeof boxes.dot, c: typeof boxes.dot) => a.l < c.r - 0.5 && c.l < a.r - 0.5 && a.t < c.b - 0.5 && c.t < a.b - 0.5;
      expect(boxes.btns.length).toBeGreaterThanOrEqual(5);
      for (const btn of boxes.btns) {
        expect(hit(boxes.dot, btn)).toBe(false);
        expect(hit(boxes.main, btn)).toBe(false);
        expect(btn.l).toBeGreaterThanOrEqual(boxes.row.l);
        expect(btn.r).toBeLessThanOrEqual(boxes.row.r + 0.5);
      }
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors).toEqual([]);
      await close();
    });
    it("Scenario: Plan costs add up on Timeline and in Compass", async () => {
      const { page, errors, close } = await onDevice(phone);
      await meetingWindow(page, "Eat");
      await (await mid(row(page, "Eat").getByTestId("row-cost"))).click();
      const q = page.getByTestId("costs-quick");
      await q.getByTestId("cost-what").fill("Lunch");
      await q.getByTestId("cost-amount").fill("14.50");
      await q.getByTestId("cost-save").click();
      await page.keyboard.press("Escape");
      // Timeline: money beside time as currency, and on the window's chapter.
      await top(page);
      await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Timeline" }).click();
      await expect(page.getByTestId("story-money").innerText()).resolves.toMatch(/Money · plan costs\s*\$14\.50 spent\s*1 plan with costs/);
      await expect(page.getByTestId("chapter-cost").first().innerText()).resolves.toBe("💵 $14.50 spent");
      await page.getByRole("tab", { name: "Week" }).click();
      await expect(page.getByTestId("story-money").innerText()).resolves.toMatch(/\$14\.50 spent/);
      await shot(page, `p81-timeline-${dev}`);
      // Compass: in Day-to-day, under the plan's name.
      await nav(page, phone, "Compass");
      await page.getByTestId("ms-spend").getByTestId("ms-class").filter({ hasText: "Day-to-day" }).click();
      const dd = page.getByTestId("spend-sheet").getByTestId("spend-class").filter({ hasText: "Day-to-day" });
      await expect(dd.getByTestId("spend-group").allInnerTexts()).resolves.toContainEqual(expect.stringMatching(/Plans · Eat\s*\$15/));
      expect(errors).toEqual([]);
      await close();
    });
  });
}
