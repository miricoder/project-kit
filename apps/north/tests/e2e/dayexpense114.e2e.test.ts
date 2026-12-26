import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

/** Slice 114. Phone- or desktop-sized synthetic demo on Plan → Windows at Wednesday 3 March 2027, 15:10. */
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

describe("An expense outside any window counts in the day (slice 114)", () => {
  for (const phone of [true, false]) {
    describe(phone ? "phone" : "desktop", () => {
      it("Scenario: I add a mobile data bill to today with no window or plan, and the daily limit counts it", async () => {
        const { page, errors, close } = await onDevice(phone);
        await setLimit(page, "100", "from");
        await meetingWindow(page, "Quantum");
        await addCost(page, "Quantum", "Coffee", "5.25", "spent");
        await closeCosts(page);
        const sum = page.getByTestId("day-summary");
        await expect(sum.getByTestId("sum-spent").innerText()).resolves.toBe("$5.25");
        await sum.getByTestId("sum-add-expense").click();
        const d = page.getByRole("dialog", { name: "Add an expense today" });
        await expect(d.getByTestId("expense-save").isDisabled()).resolves.toBe(true);
        await d.getByTestId("expense-text").fill("Mobile data");
        await d.getByTestId("expense-amount").fill("69");
        await d.getByTestId("expense-save").click();
        await d.waitFor({ state: "hidden" });
        await expect(sum.getByTestId("sum-spent").innerText()).resolves.toBe("$74.25");
        await expect(sum.getByTestId("sum-left").innerText()).resolves.toMatch(/\$25\.75 left of \$100\.00/);
        await expect(sum.getByTestId("sum-own-line").innerText()).resolves.toMatch(/Mobile data\s+spent\s+\$69\.00/);
        await expect(page.getByTestId("windows-msg").innerText()).resolves.toMatch(/Mobile data \$69\.00 spent today\. It counts in the daily limit\./);
        // Still there after leaving and coming back, and on no window or plan.
        await (phone ? page.locator(".bottomnav").getByRole("link", { name: "Compass" }) : page.getByRole("link", { name: "Compass", exact: true }).first()).click();
        await toWindows(page, phone);
        await expect(sum.getByTestId("sum-spent").innerText()).resolves.toBe("$74.25");
        await expect(row(page, "Quantum").getByTestId("row-cost").innerText()).resolves.toBe("$5.25");
        await shot(page, `dayexpense114-${phone ? "phone" : "desktop"}`);
        // Removed: the day is back to the coffee.
        await sum.getByTestId("sum-own-remove").click();
        await expect.poll(() => sum.getByTestId("sum-spent").innerText()).toBe("$5.25");
        await expect(sum.getByTestId("sum-own").count()).resolves.toBe(0);
        expect(errors).toEqual([]);
        await close();
      });
    });
  }
});
