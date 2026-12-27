import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, yesStarted } from "./helpers.ts";

afterAll(closeBrowser);

const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };

/** Phone- or desktop-sized demo workspace on Plan → Windows at Wednesday 3 March 2027, 15:10. */
async function onDevice(phone: boolean) {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e))); (page as unknown as { errors: string[] }).errors = errors;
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
  return { page, close: () => ctx.close() };
}
const top = (page: Page) => page.evaluate(() => window.scrollTo(0, 0));
const addPlan = async (page: Page, text: string) => {
  const f = page.getByRole("form", { name: "Add a plan" });
  await (await mid(f.getByLabel("New plan"))).fill(text);
  await f.getByRole("button", { name: "Add", exact: true }).click();
};
const startHour = async (page: Page) => {
  await top(page);
  await page.getByTestId("start-window").click();
  const st = page.getByTestId("start-sheet");
  await st.getByRole("button", { name: "1 h", exact: true }).click();
  await st.getByTestId("start-go").click();
  await top(page);
};

const SHOTS = process.env.NORTH_SHOTS;
const tick = async (page: Page, min: number) => { await page.clock.runFor(min * 60_000); await page.waitForTimeout(250); };

async function sharedTime(phone: boolean) {
  const { page, close } = await onDevice(phone);
  const errors = (page as unknown as { errors: string[] }).errors;
  await startHour(page);                                      // 15:10–16:10
  await addPlan(page, "WOD 15:10-15:40");
  await addPlan(page, "BCF 15:30-16:10");                     // shares 10 min with WOD
  const load = page.getByTestId("window-row").filter({ hasText: "15:10–16:10" }).getByTestId("win-load");
  // 30 + 40 min, but 10 of them are the same minutes: 1 h of the window's 1 h, not over.
  await expect.poll(() => load.textContent()).toBe("1 h of 1 h planned");
  expect(await load.getAttribute("class")).not.toContain("over");
  expect(await page.getByText(/is full:/).count()).toBe(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/s54-${phone ? "phone" : "desktop"}-fits.png`, fullPage: true });
  // A plan that runs past the window's end makes it over: 15:10–16:30 is 1 h 20 min.
  await addPlan(page, "Stretch 16:00-16:30");
  await expect.poll(() => load.textContent()).toBe("1 h 20 min of 1 h planned · over · Stretch runs outside the window");
  expect(await load.getAttribute("class")).toContain("over");
  expect(errors).toEqual([]);
  await close();
  // A plan that fits in time but runs past the end is named, without "over".
  const two = await onDevice(phone);
  await startHour(two.page);
  await addPlan(two.page, "Stretch 16:00-16:30");
  await expect.poll(() => two.page.getByTestId("window-row").filter({ hasText: "15:10–16:10" }).getByTestId("win-load").textContent())
    .toBe("30 min of 1 h planned · Stretch runs outside the window");
  if (SHOTS) await two.page.screenshot({ path: `${SHOTS}/s54-${phone ? "phone" : "desktop"}-outside.png`, fullPage: true });
  // Pull its finish back inside the window, as you did with BCF: the length follows the times and the warning goes.
  await (await mid(two.page.getByTestId("win-plan").filter({ hasText: "Stretch" }).locator(".win-plan-main"))).click();
  await two.page.getByRole("dialog").getByLabel("Starts", { exact: true }).fill("15:50");
  await two.page.getByRole("dialog").getByLabel("Finish or deadline").fill("16:10");
  expect(await two.page.getByRole("dialog").getByLabel("Duration (minutes)").inputValue()).toBe("20");
  await two.page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(() => two.page.getByTestId("window-row").filter({ hasText: "15:10–16:10" }).getByTestId("win-load").textContent()).toBe("20 min of 1 h planned");
  expect(await two.page.getByTestId("plan-day-summary-full").textContent()).toContain("20 min");
  expect((two.page as unknown as { errors: string[] }).errors).toEqual([]);
  await two.close();
}

async function clockDay(phone: boolean) {
  const { page, close } = await onDevice(phone);
  const errors = (page as unknown as { errors: string[] }).errors;
  await startHour(page);                                        // Wed 3 Mar, 15:10–16:10
  await addPlan(page, "BCF");
  await (await mid(page.getByTestId("row-clock-in").first())).click();
  await page.waitForTimeout(200);
  // Move the window to Thursday: it was clocked in on Wednesday.
  await top(page);
  await page.getByTestId("window-row").filter({ hasText: "15:10–16:10" }).getByRole("button", { name: /Edit window/ }).click();
  await page.getByTestId("window-day").fill("2027-03-04");
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  // The view follows the window to Thursday.
  await expect.poll(() => page.getByTestId("windows-date").textContent()).toMatch(/Thu Mar 4/);
  const line = page.getByTestId("window-row").filter({ hasText: "15:10–16:10" }).getByTestId("win-clock-row");
  // Wednesday's clock-in is not Thursday's (owner bug 2026-12-16): no "24 h early", only what is running since when.
  await expect.poll(() => line.textContent()).toMatch(/^on BCF since Wed 15:10/);
  // The plan's own row says the day too.
  expect(await page.getByTestId("win-plan").filter({ hasText: "BCF" }).textContent()).toContain("in Wed 15:10");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/s55-${phone ? "phone" : "desktop"}-day.png`, fullPage: true });
  expect(errors).toEqual([]);
  await close();
}

async function aheadOfTime(phone: boolean) {
  const { page, close } = await onDevice(phone);
  const errors = (page as unknown as { errors: string[] }).errors;
  await startHour(page);                                         // 15:10–16:10
  await addPlan(page, "CMTS 15:10-15:49");
  await addPlan(page, "Draft 15:50-16:10");
  // At 15:16 the window's start moves to 15:15: CMTS was planned before the window started, as in yours.
  await tick(page, 6);
  await top(page);
  await page.getByTestId("window-row").filter({ hasText: "15:10–16:10" }).getByRole("button", { name: /Edit window/ }).click();
  await page.getByRole("dialog").getByLabel("Starts", { exact: true }).fill("15:15");
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  const row = page.getByTestId("window-row").filter({ hasText: "15:15–16:10" });
  const load = row.getByTestId("win-load");
  // A window already running is not "outside" for minutes already past.
  await expect.poll(() => load.textContent()).toBe("59 min of 55 min planned · over");
  // Clock CMTS 15:16–15:25 (9 min of 39) and it is done: faster, and no outside warning.
  await (await mid(row.getByTestId("win-plan").filter({ hasText: "CMTS" }).getByTestId("row-clock-in"))).click();
  await tick(page, 9);
  await (await mid(row.getByTestId("win-plan").filter({ hasText: "CMTS" }).getByTestId("row-complete"))).click();
  await yesStarted(page);
  await expect.poll(() => row.getByTestId("win-plan").filter({ hasText: "CMTS" }).getByTestId("plan-early").textContent()).toBe("✓ 30 min faster");
  expect(await load.textContent()).not.toContain("outside");
  // Tick Draft done at 15:30, 40 min before its 16:10 finish: early.
  await tick(page, 5);
  await (await mid(row.getByRole("checkbox", { name: "Draft done" }))).click();
  await expect.poll(() => row.getByTestId("win-plan").filter({ hasText: "Draft" }).getByTestId("plan-early").textContent()).toBe("✓ 20 min early");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/s56-${phone ? "phone" : "desktop"}-early.png`, fullPage: true });
  expect(errors).toEqual([]);
  await close();
}

describe("slice 56: done ahead of time, never outside", () => {
  it("Scenario: A plan done ahead of time is marked, and is never outside its window (phone)", async () => { await aheadOfTime(true); });
  it("Scenario: A plan done ahead of time is marked, and is never outside its window (desktop)", async () => { await aheadOfTime(false); });
});

describe("slice 55: the clock line says the day when it is another day", () => {
  it("Scenario: Clocked in the day before a window says which day (phone)", async () => { await clockDay(true); });
  it("Scenario: Clocked in the day before a window says which day (desktop)", async () => { await clockDay(false); });
});

describe("slice 54: plans that share time are counted once", () => {
  it("Scenario: Plans whose times overlap inside the window are not over (phone)", async () => { await sharedTime(true); });
  it("Scenario: Plans whose times overlap inside the window are not over (desktop)", async () => { await sharedTime(false); });
});
