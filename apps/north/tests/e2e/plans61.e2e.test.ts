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
const addPlan = async (page: Page, text: string) => {
  const f = page.getByRole("form", { name: "Add a plan" });
  await (await mid(f.getByLabel("New plan"))).fill(text);
  await f.getByRole("button", { name: "Add", exact: true }).click();
};
const go = async (page: Page, r: string) => { await page.evaluate((h) => { location.hash = h; }, `#/${r}`); };
/** Leave NORTH for a while, then open it again on Plan → Windows. */
const away = async (page: Page, min: number) => {
  await go(page, "today");
  await page.clock.runFor(min * 60_000);
  await go(page, "plan");
  await page.getByTestId("view-windows").waitFor();
  await page.waitForTimeout(300);
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
};

const SHOTS = process.env.NORTH_SHOTS;

async function closedBelow(phone: boolean, upTo: "sheet" | "multitask" | "closed") {
  const { page, errors, close } = await onDevice(phone);
  const tag = phone ? "phone" : "desktop";
  await top(page);
  await page.getByTestId("start-window").click();
  const st = page.getByTestId("start-sheet");
  await st.getByRole("button", { name: "1 h", exact: true }).click();
  await st.getByTestId("start-go").click();                    // A: Wed 3 Mar 15:10–16:10
  await top(page);
  await addPlan(page, "Write the report");
  await addPlan(page, "Call the bank");
  const a = () => page.getByTestId("window-row").filter({ hasText: "15:10–16:10" });

  // An open window's plans can be hidden and shown again.
  await (await mid(a().getByTestId("plans-toggle"))).click();
  await expect.poll(() => a().locator("[data-plan-id]").count()).toBe(0);
  await a().getByTestId("plans-toggle").click();
  await expect.poll(() => a().locator("[data-plan-id]").count()).toBe(2);

  // B: 15:40–16:40, made from the window sheet, with a long plan: it fits on the phone.
  await (await mid(page.getByTestId("window-slot").filter({ hasText: "Free" }).last().locator("button"))).click();
  const sheet = page.getByTestId("window-sheet");
  await sheet.getByLabel("Starts").fill("15:40");
  await sheet.getByLabel("Ends").fill("16:40");
  await sheet.getByLabel("New plan").fill("Pick a domain name for the portfolio site and check it is free");
  await sheet.getByRole("button", { name: "Add plan" }).click();
  const card = sheet.getByTestId("sheet-plan");
  await (await mid(card)).waitFor();
  const box = await card.locator(".sheet-plan-text").boundingBox(), cardBox = (await card.boundingBox())!;
  expect(box!.width).toBeGreaterThan(cardBox.width * 0.6);     // the name has the card's width, not one letter per line
  expect(await card.getByLabel(/planned start$/).isVisible()).toBe(true);
  expect(await card.getByRole("button", { name: /^Move / }).isVisible()).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(phone ? 390 : 1280);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/s61-${tag}-sheet.png` });
  if (upTo === "sheet") { expect(errors).toEqual([]); await close(); return; }
  await (await mid(sheet.getByRole("button", { name: "Save", exact: true }))).click();
  const b = () => page.getByTestId("window-row").filter({ hasText: "15:40–16:40" });
  await b().waitFor();

  // Every plan in both done: both windows show the multitasking win, and How I did counts it.
  for (const name of ["Write the report", "Call the bank"]) await (await mid(page.getByRole("checkbox", { name: `${name} done` }))).check();
  await (await mid(b().getByTestId("plans-toggle"))).click().catch(() => {});
  if (!(await b().locator("[data-plan-id]").count())) await b().getByTestId("plans-toggle").click();
  await (await mid(page.getByRole("checkbox", { name: /Pick a domain name.* done$/ }))).check();
  await expect.poll(() => a().getByTestId("multitask-label").innerText()).toMatch(/Multitasked with .*15:40 · 30 min together/);
  expect(await b().getByTestId("multitask-label").innerText()).toMatch(/Multitasked with .*15:10 · 30 min together/);
  expect(await page.getByTestId("analysis-multi").innerText()).toMatch(/^⚡ 1 multitasking win: .* \(30 min together\)$/);

  if (upTo === "multitask") { expect(errors).toEqual([]); await close(); return; }
  // Close A: it leaves the timeline for the Closed section below, folded, with Show/Hide plans.
  await top(page);
  await page.getByTestId("win-live").getByRole("button", { name: /^Open / }).first().click();
  await (await mid(page.getByTestId("window-close-now"))).click();
  await (await mid(page.getByTestId("closeout").getByTestId("closeout-save"))).click();
  const closed = page.getByTestId("windows-closed");
  await closed.waitFor();
  expect(await page.getByTestId("windows-day").getByTestId("window-row").filter({ hasText: "15:10–16:10" }).count()).toBe(0);
  expect(await closed.getByTestId("closed-toggle").innerText()).toMatch(/Closed · 1 window · avg 100%/);
  const ca = closed.getByTestId("window-row");
  expect(await ca.locator("[data-plan-id]").count()).toBe(0);
  expect(await ca.getByTestId("multitask-label").count()).toBe(1);
  await (await mid(ca.getByTestId("closed-plans-toggle"))).click();
  await expect.poll(() => ca.locator("[data-plan-id]").count()).toBe(2);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/s61-${tag}-closed.png` });
  await ca.getByTestId("closed-plans-toggle").click();
  await expect.poll(() => ca.locator("[data-plan-id]").count()).toBe(0);
  // The whole section folds away and back.
  await closed.getByTestId("closed-toggle").click();
  await expect.poll(() => closed.getByTestId("window-row").count()).toBe(0);
  await closed.getByTestId("closed-toggle").click();
  await expect.poll(() => closed.getByTestId("window-row").count()).toBe(1);
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(phone ? 390 : 1280);
  await close();
}

describe("slice 61: closed windows below, plans that fit, multitasking wins", () => {
  for (const phone of [true, false]) {
    const d = phone ? "phone" : "desktop";
    it(`Scenario: Closed windows move below the day and their plans can be hidden (${d})`, async () => { await closedBelow(phone, "closed"); });
  }
  it("Scenario: Plans fit in the window sheet (phone)", async () => { await closedBelow(true, "sheet"); });
  it("Scenario: Overlapping windows both done are a multitasking win (phone)", async () => { await closedBelow(true, "multitask"); });
});
