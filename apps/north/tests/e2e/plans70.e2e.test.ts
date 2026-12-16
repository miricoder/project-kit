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
const addOn = async (wp: Locator, dayIso: string, what: "task" | "cost", text: string, amount?: string, kind?: string) => {
  const d = dayIso ? wp.locator(`[data-day="${dayIso}"]`) : wp.getByTestId("window-whole");
  await (await mid(d.getByTestId(what === "task" ? "day-add-task" : "day-add-cost"))).click();
  await d.getByTestId(what === "task" ? "day-task-text" : "day-cost-text").fill(text);
  if (amount) await d.getByTestId("day-cost-amount").fill(amount);
  if (kind) await d.getByTestId("day-cost-kind").selectOption(kind);
  await d.getByTestId("day-add-save").click();
  return d;
};

const nav = async (page: Page, phone: boolean, name: string) => (phone ? page.locator(".bottomnav").getByRole("link", { name }) : page.getByRole("link", { name, exact: true }).first()).click();
const ruleCount = async (page: Page, phone: boolean) => {
  await nav(page, phone, "Forecast");
  const n = Number(await page.locator("li", { hasText: "Rules and trip costs" }).locator(".num").innerText());
  await nav(page, phone, "Plan");
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
  await page.getByTestId("view-windows").waitFor();
  return n;
};

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`The budget tab and Approve (slice 70) · ${dev}`, () => {
    it("Scenario: Plan, spent and left for each line of the budget", async () => {
      const { page, errors, close } = await onDevice(phone);
      const wp = await makeWindow(page);
      await addOn(wp, "2027-03-12", "cost", "Hotel night", "180", "stay");
      await wp.getByTestId("wp-tab-budget").click();
      const bt = wp.getByTestId("budget-tab");
      await bt.getByTestId("budget-add").click();
      await bt.getByTestId("day-cost-text").fill("Race ticket");
      await bt.getByTestId("day-cost-amount").fill("190");
      await bt.getByTestId("day-cost-kind").selectOption("event");
      await bt.getByTestId("day-add-save").click();
      await bt.getByTestId("budget-add").click();
      await bt.getByTestId("day-cost-text").fill("Race ticket paid");
      await bt.getByTestId("day-cost-amount").fill("190");
      await bt.getByTestId("day-cost-kind").selectOption("event");
      await bt.getByTestId("day-cost-paid").check();
      await bt.getByTestId("day-add-save").click();
      await expect(bt.locator('[data-kind="event"]').innerText()).resolves.toMatch(/Event\s+\$190\s+\$190\s+\$0/);
      await expect(bt.locator('[data-kind="stay"]').innerText()).resolves.toMatch(/Stay\s+\$180\s+–\s+\$180/);
      await expect(bt.getByTestId("budget-total").innerText()).resolves.toMatch(/Total\s+\$370\s+\$190\s+\$180/);
      await expect(wp.getByTestId("wp-budget").innerText()).resolves.toBe("$370");
      await shot(page, `p70-budget-${dev}`);
      // The paid line shows as paid on the Days tab too.
      await wp.getByTestId("wp-tab-days").click();
      await expect(wp.getByTestId("window-whole").innerText()).resolves.toMatch(/Race ticket paid\s*· Event · paid/);
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Approve adds what is left to the Forecast", async () => {
      const { page, errors, close } = await onDevice(phone);
      const before = await ruleCount(page, phone);
      const wp = await makeWindow(page);
      await wp.getByTestId("wp-tab-budget").click();
      const bt = wp.getByTestId("budget-tab");
      await expect(bt.getByTestId("budget-approve").isDisabled()).resolves.toBe(true);
      await bt.getByTestId("budget-add").click();
      await bt.getByTestId("day-cost-text").fill("Hotel 5 nights");
      await bt.getByTestId("day-cost-amount").fill("900");
      await bt.getByTestId("day-cost-kind").selectOption("stay");
      await bt.getByTestId("day-cost-day").selectOption("2027-03-10");
      await bt.getByTestId("day-add-save").click();
      await expect(bt.getByTestId("budget-approve").innerText()).resolves.toBe("Approve · add $900 to Forecast");
      await bt.getByTestId("budget-approve").click();
      await expect(bt.getByTestId("budget-approved").innerText()).resolves.toMatch(/Approved Mar 3[\s\S]*\$900 left to pay is in your Forecast/);
      await shot(page, `p70-approved-${dev}`);
      await page.keyboard.press("Escape");
      await expect.poll(() => page.getByTestId("window-page").count()).toBe(0);
      expect(await ruleCount(page, phone)).toBe(before + 1);
      expect(errors).toEqual([]);
      await close();
    });
  });
}
