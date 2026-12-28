import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

/** Phone- or desktop-sized synthetic demo on Plan → Windows at Wednesday 3 March 2027, 15:10. */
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
  await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });
  await toWindows(page, phone);
  return { page, errors, close: () => ctx.close() };
}
async function toWindows(page: Page, phone: boolean) {
  await (phone ? page.locator(".bottomnav").getByRole("link", { name: "Plan" }) : page.getByRole("link", { name: "Plan", exact: true }).first()).click();
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
  await page.getByTestId("view-windows").waitFor();
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
}
const top = (page: Page) => page.evaluate(() => window.scrollTo(0, 0));
const addPlan = async (page: Page, text: string) => {
  const f = page.getByRole("form", { name: "Add a plan" });
  await (await mid(f.getByLabel("New plan"))).fill(text);
  await f.getByRole("button", { name: "Add", exact: true }).click();
};
/** A window from 15:00 to 16:00 with one plan. */
async function meetingWindow(page: Page, text: string) {
  await page.getByTestId("start-window").click();
  const st = page.getByTestId("start-sheet");
  await st.getByTestId("start-time").fill("15:00");
  await st.getByRole("button", { name: "1 h", exact: true }).click();
  await st.getByTestId("start-go").click();
  await addPlan(page, text);
  await top(page);
}
const row = (page: Page, text: string) => page.getByTestId("win-plan").filter({ has: page.locator(".win-plan-main", { hasText: text }) });
async function addCost(page: Page, plan: string, what: string, amount: string, status: "spent" | "planned") {
  const q = page.getByTestId("costs-quick");
  if (!(await q.isVisible())) await (await mid(row(page, plan).getByTestId("row-cost"))).click();
  await q.getByTestId(status === "spent" ? "cost-spent" : "cost-planned").click();
  await q.getByTestId("cost-what").fill(what);
  await q.getByTestId("cost-amount").fill(amount);
  await q.getByTestId("cost-save").click();
}
const closeCosts = async (page: Page) => { if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape"); await top(page); };
async function setLimit(page: Page, amount: string, scope: "from" | "day") {
  const sum = page.getByTestId("day-summary");
  await sum.getByTestId("budget-limit-open").click();
  const d = page.getByRole("dialog", { name: "Daily spending limit" });
  await d.getByTestId("budget-limit-amount").fill(amount);
  await d.getByTestId(scope === "from" ? "budget-scope-from" : "budget-scope-day").check();
  await d.getByTestId("budget-limit-save").click();
  await d.waitFor({ state: "hidden" });
}

describe("Day at a glance and daily spending limit (slice 95)", () => {
  for (const phone of [true, false]) {
    const dev = phone ? "phone" : "desktop";
    describe(dev, () => {
      it("Scenario: The day at a glance sums up time and money at the top of Windows", async () => {
        const { page, errors, close } = await onDevice(phone);
        const sum = page.getByTestId("day-summary");
        await expect(sum.isVisible()).resolves.toBe(true);
        // Up top: above Plan ahead and the windows dashboard.
        const y = async (l: Locator) => (await l.boundingBox())!.y;
        expect(await y(sum)).toBeLessThan(await y(page.getByTestId("plan-ahead-open")));
        expect(await y(sum)).toBeLessThan(await y(page.getByTestId("windows-dashboard")));
        await expect(sum.innerText()).resolves.toMatch(/Today at a glance/);
        await expect(sum.getByTestId("sum-spent").innerText()).resolves.toBe("$0.00");
        await expect(sum.getByTestId("sum-left").innerText()).resolves.toBe("No daily limit");
        await meetingWindow(page, "Lunch with a synthetic friend");
        await addCost(page, "Lunch with a synthetic friend", "Lunch", "18.40", "spent");
        await addCost(page, "Lunch with a synthetic friend", "Cab back", "9", "planned");
        await closeCosts(page);
        await expect(sum.getByTestId("sum-spent").innerText()).resolves.toBe("$18.40");
        await expect(sum.getByTestId("sum-planned").innerText()).resolves.toBe(" + $9.00 planned");
        // Time: what is done of what is planned, as a share.
        await expect(sum.getByTestId("sum-time").innerText()).resolves.toMatch(/0 min of 30 min done/);
        await expect(sum.getByTestId("sum-time-line").innerText()).resolves.toMatch(/0% efficient/);
        // The card fits the screen: no sideways scroll.
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await shot(page, `summary95-glance-${dev}`);
        expect(errors).toEqual([]);
        await close();
      }, 120_000);

      it("Scenario: A daily spending limit warns before and alerts when the day goes over it", async () => {
        const { page, errors, close } = await onDevice(phone);
        const sum = page.getByTestId("day-summary");
        await expect(sum.getByTestId("budget-limit-open").innerText()).resolves.toBe("Set daily limit");
        await setLimit(page, "30", "from");
        await expect(page.getByText("Daily limit $30.00 from today on.").count()).resolves.toBeGreaterThan(0);
        await expect(sum.getByTestId("sum-limit").innerText()).resolves.toBe("$30.00");
        await meetingWindow(page, "Groceries run");
        await addCost(page, "Groceries run", "Groceries", "12", "spent");
        await closeCosts(page);
        await expect(sum.getByTestId("sum-left").innerText()).resolves.toBe("$18.00 left of $30.00");
        expect(await sum.getByTestId("budget-alert").count()).toBe(0);
        // Planned costs that would take the day over: a heads-up, not yet an alert.
        await addCost(page, "Groceries run", "Dinner out", "25", "planned");
        await closeCosts(page);
        await expect(sum.getByTestId("budget-alert").innerText()).resolves.toMatch(/Heads up: with \$25\.00 still planned, today would end \$7\.00 over the limit/);
        await shot(page, `summary95-warn-${dev}`);
        // Spending over the limit: an alert on screen.
        await addCost(page, "Groceries run", "Pharmacy", "20", "spent");
        await closeCosts(page);
        const alert = sum.getByRole("alert");
        await expect(alert.innerText()).resolves.toMatch(/Over the daily limit by \$2\.00/);
        await expect(sum.getByTestId("sum-left").innerText()).resolves.toBe("$2.00 over $30.00");
        await shot(page, `summary95-over-${dev}`);
        // Every day from today on: tomorrow has the same limit; a one-day change holds for that day only.
        await page.getByRole("button", { name: "Next day" }).click();
        await expect(sum.getByTestId("sum-limit").innerText()).resolves.toBe("$30.00");
        await expect(sum.getByTestId("sum-left").innerText()).resolves.toBe("$30.00 left of $30.00");
        await setLimit(page, "80", "day");
        await expect(sum.getByTestId("sum-limit").innerText()).resolves.toBe("$80.00");
        await page.getByRole("button", { name: "Next day" }).click();
        await expect(sum.getByTestId("sum-limit").innerText()).resolves.toBe("$30.00");
        expect(errors).toEqual([]);
        await close();
      }, 150_000);

      it("Scenario: Setting a daily limit keeps every plan, window and cost already there", async () => {
        const { page, errors, close } = await onDevice(phone);
        await meetingWindow(page, "Synthetic studio session");
        await addCost(page, "Synthetic studio session", "Studio hire", "40", "spent");
        await closeCosts(page);
        const plans = await page.getByTestId("win-plan").count();
        const windows = await page.getByTestId("window-row").count();
        const before = await page.getByTestId("saved-chip").getAttribute("data-saved");
        await setLimit(page, "25", "from");
        // Reload once the encrypted save has finished: the vault keeps the limit, and nothing else changed.
        await expect.poll(() => page.getByTestId("saved-chip").getAttribute("data-saved")).not.toBe(before);
        await page.reload();
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByRole("button", { name: /^unlock/i }).click();
        await page.locator("main").waitFor();
        await toWindows(page, phone);
        const sum = page.getByTestId("day-summary");
        await expect(sum.getByTestId("sum-limit").innerText()).resolves.toBe("$25.00");
        await expect(sum.getByTestId("sum-spent").innerText()).resolves.toBe("$40.00");
        await expect(page.getByTestId("win-plan").count()).resolves.toBe(plans);
        await expect(page.getByTestId("window-row").count()).resolves.toBe(windows);
        await expect(row(page, "Synthetic studio session").count()).resolves.toBe(1);
        await expect(sum.getByRole("alert").innerText()).resolves.toMatch(/Over the daily limit by \$15\.00/);
        expect(errors).toEqual([]);
        await close();
      }, 150_000);
    });
  }
});

describe("Daily limit on Timeline (slice 96)", () => {
  for (const phone of [true, false]) {
    const dev = phone ? "phone" : "desktop";
    describe(dev, () => {
      it("Scenario: Timeline shows whether each day kept to the daily limit and how much was saved or overspent", async () => {
        const { page, errors, close } = await onDevice(phone);
        const toTimeline = async () => { await top(page); await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Timeline" }).click(); await page.getByTestId("tl-story").waitFor(); };
        const scale = async (s: string) => {
          const tab = page.getByRole("tablist", { name: "Story scale" }).getByRole("tab", { name: s });
          await tab.click();
          await page.waitForFunction((n) => [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].some((t) => t.textContent === n), s);
          await page.waitForTimeout(300);
        };
        const card = page.getByTestId("story-limit");
        // Before a limit: Timeline says so and where to set one.
        await toTimeline();
        await scale("Day");
        await expect(card.getByTestId("story-limit-head").innerText()).resolves.toBe("No limit set");
        // A $30 limit every day from Monday 1 March; $40 spent today (Wednesday 3 March).
        await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
        await page.getByRole("button", { name: "Previous day" }).click();
        await page.getByRole("button", { name: "Previous day" }).click();
        await setLimit(page, "30", "from");
        await page.locator(".windows-day").getByRole("button", { name: "Today", exact: true }).click();
        await meetingWindow(page, "Synthetic team dinner");
        await addCost(page, "Synthetic team dinner", "Dinner", "40", "spent");
        await closeCosts(page);
        await toTimeline();
        await scale("Day");
        await expect(card.getByTestId("story-limit-head").innerText()).resolves.toBe("Overspent $10.00");
        await expect(card.getByTestId("story-limit-line").innerText()).resolves.toBe("Over the $30.00 limit · spent $40.00");
        await scale("Week");
        await expect(card.getByTestId("story-limit-head").innerText()).resolves.toBe("Saved $50.00");
        await expect(card.getByTestId("story-limit-line").innerText()).resolves.toBe("2 of 3 days within the limit · 0-day streak · spent $40.00 of $90.00");
        await expect(card.getByTestId("story-limit-day").evaluateAll((els) => els.map((e) => e.getAttribute("data-kept")))).resolves.toEqual(["yes", "yes", "no"]);
        await expect(card.innerText()).resolves.toMatch(/Daily spending limit so far/);
        await (await mid(card)).isVisible();
        await shot(page, `summary96-week-${dev}`);
        await scale("Month");
        await expect(card.getByTestId("story-limit-head").innerText()).resolves.toBe("Saved $50.00");
        // The week before the limit started: nothing to count.
        await scale("Week");
        await page.getByRole("button", { name: "Previous week" }).click();
        await page.getByTestId("story-title").filter({ hasText: "Week 8" }).waitFor();
        await expect(card.getByTestId("story-limit-head").innerText()).resolves.toBe("No limit set");
        expect(errors).toEqual([]);
        await close();
      }, 150_000);
    });
  }
});
