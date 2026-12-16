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
/** A window from today (Wed Mar 3) for 6 days, with a budget. */
async function makeToday(page: Page) {
  await top(page);
  await page.getByTestId("plan-ahead-open").click(); await page.getByTestId("ahead-calendar").click();
  const nw = page.getByTestId("new-window");
  await nw.getByTestId("nw-month").filter({ hasText: "March" }).click();
  await nw.getByTestId("nw-day").filter({ hasText: /^3$/ }).click();
  await nw.getByTestId("nw-next").click();
  await nw.getByTestId("nw-count").fill("6");
  await nw.getByTestId("nw-name").fill("Launch week");
  await nw.getByTestId("nw-budget").check();
  await (await mid(nw.getByTestId("nw-create"))).click();
  const wp = page.getByTestId("window-page"); await wp.waitFor(); return wp;
}

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`Velocity and Compass (slice 73) · ${dev}`, () => {
    it("Scenario: Velocity shows the plan against what is done and spent", async () => {
      const { page, errors, close } = await onDevice(phone);
      const wp = await makeToday(page);
      const d3 = await addOn(wp, "2027-03-03", "task", "Write the brief");
      await addOn(wp, "2027-03-04", "task", "Send invites");
      await addOn(wp, "2027-03-03", "cost", "Venue deposit", "100", "event");
      await d3.getByRole("checkbox", { name: "Write the brief done" }).check();
      await d3.getByTestId("day-add-cost").click();
      await d3.getByTestId("day-cost-text").fill("Deposit paid");
      await d3.getByTestId("day-cost-amount").fill("40");
      await d3.getByTestId("day-cost-paid").check();
      await d3.getByTestId("day-add-save").click();
      await wp.getByTestId("wp-tab-velocity").click();
      const vt = wp.getByTestId("velocity-tab");
      await expect(vt.getByTestId("velocity-advice").innerText()).resolves.toBe("On track. Tasks on plan, $60 under plan so far.");
      await expect(vt.getByTestId("velocity-tasks").innerText()).resolves.toMatch(/Tasks 1 of 2 · plan by today 1/);
      await expect(vt.getByTestId("velocity-money").innerText()).resolves.toMatch(/Money \$40 of \$100 · plan by today \$100/);
      await expect(vt.locator(".spark-plan").count()).resolves.toBe(2);
      await expect(vt.locator(".spark-actual").count()).resolves.toBe(2);
      await shot(page, `p73-velocity-${dev}`);
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Compass lists every window with its velocity and money", async () => {
      const { page, errors, close } = await onDevice(phone);
      const wp = await makeWindow(page);
      await addOn(wp, "2027-03-12", "task", "Race 10:00");
      await addOn(wp, "2027-03-12", "cost", "Hotel night", "180", "stay");
      await page.keyboard.press("Escape");
      await expect.poll(() => page.getByTestId("window-page").count()).toBe(0);
      await nav(page, phone, "Compass");
      const card = page.getByTestId("compass-costs");
      await expect(card.getByTestId("compass-approve").innerText()).resolves.toBe("Budget to approve: Hyrox Glasgow");
      const row = card.getByTestId("compass-window").filter({ hasText: "Hyrox Glasgow" });
      await expect(row.innerText()).resolves.toMatch(/Hyrox Glasgow\s*in 7 days\s*0 of 1 tasks · \$0 of \$180\s*Next: Race 10:00 · due Mar 12/);
      await shot(page, `p73-compass-${dev}`);
      await row.click();
      await expect(page.getByTestId("window-page").getByTestId("wp-range").innerText()).resolves.toContain("Mar 10 – Mar 15");
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors).toEqual([]);
      await close();
    });
  });
}
