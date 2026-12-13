import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors } from "./helpers.ts";

afterAll(closeBrowser);

const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };

/** Phone-sized demo workspace on Plan → Windows at Wednesday 3 March 2027, 15:10, with a running clock and a notification recorder. */
async function focusOnPhone() {
  const ctx = await (await launch()).newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e))); (page as unknown as { errors: string[] }).errors = errors;
  await page.addInitScript(() => {
    const w = window as unknown as { __notes: string[]; Notification: unknown };
    w.__notes = [];
    class FakeNote { static permission = "granted"; static requestPermission = async () => "granted"; constructor(t: string, o?: { body?: string }) { w.__notes.push(`${t} | ${o?.body ?? ""}`); } }
    w.Notification = FakeNote;
    if (navigator.serviceWorker) navigator.serviceWorker.getRegistration = async () => undefined;
  });
  await page.clock.install({ time: new Date("2027-03-03T15:10:00") });
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  await page.locator(".bottomnav").getByRole("link", { name: "Plan" }).click();
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
  await page.getByTestId("view-windows").waitFor();
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
  return { page, close: () => ctx.close() };
}
const notes = (page: Page) => page.evaluate(() => (window as unknown as { __notes: string[] }).__notes);
const addPlan = async (page: Page, text: string) => {
  const f = page.getByRole("form", { name: "Add a plan" });
  await (await mid(f.getByLabel("New plan"))).fill(text);
  await f.getByRole("button", { name: "Add", exact: true }).click();
};
/** A window set for later from a free slot: it waits for me to clock in. */
const laterWindow = async (page: Page, slot: string) => {
  if (await page.getByTestId("show-earlier").count()) await page.getByTestId("show-earlier").click();
  await (await mid(page.getByRole("button", { name: new RegExp(`^Set a window ${slot}`) }))).click();
  await page.getByTestId("window-sheet").waitFor();
  await page.keyboard.press("Escape");
};
const top = (page: Page) => page.evaluate(() => window.scrollTo(0, 0));

describe("Focus windows, clock in and the Timeline story", () => {
  it("Scenario: Start a window from the current hour and name it", async () => {
    const { page, close } = await focusOnPhone();
    await page.getByTestId("start-window").click();
    const st = page.getByTestId("start-sheet");
    await expect(st.getByTestId("start-preview").innerText()).resolves.toMatch(/^15:10–17:10 · from now, .+ time/);
    await expect(st.getByTestId("start-title").getAttribute("placeholder")).resolves.toMatch(/Window \d+ · 15:10/);
    await st.getByTestId("start-go").click();
    const live = page.getByTestId("win-live");
    await expect(live.innerText()).resolves.toMatch(/Window \d+ · 15:10[\s\S]*15:10–17:10/);
    await expect(page.getByTestId("start-window").innerText()).resolves.toBe("Clock in now");
    await expect(page.getByTestId("clocked-in").innerText()).resolves.toMatch(/Clocked in 15:10 · ends 17:10/);
    // A named one keeps its name.
    await page.clock.runFor(2 * 3600_000 + 60_000);
    await page.getByTestId("start-window").click();
    await page.getByTestId("start-title").fill("Portfolio");
    await page.getByTestId("start-go").click();
    await expect(page.getByTestId("win-live").innerText()).resolves.toMatch(/Portfolio/);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: A window's line shows its pace", async () => {
    const { page, close } = await focusOnPhone();
    await page.getByTestId("start-window").click();
    await page.getByTestId("start-go").click();
    await addPlan(page, "Draft the proposal 30m");
    await addPlan(page, "Email the printer 15m");
    await top(page);
    await expect(page.getByTestId("win-burn").isVisible()).resolves.toBe(true);
    await expect(page.getByTestId("win-pace").innerText()).resolves.toMatch(/On pace|Not started/);
    // An hour in with nothing done: behind the line.
    await page.clock.runFor(60 * 60_000);
    await expect.poll(() => page.getByTestId("win-pace").innerText()).toMatch(/Behind|Urgent/);
    await expect(page.getByTestId("win-sentence").innerText()).resolves.not.toBe("");
    await (await mid(page.getByRole("checkbox", { name: "Draft the proposal done" }))).check();
    await (await mid(page.getByRole("checkbox", { name: "Email the printer done" }))).check();
    await expect.poll(() => page.getByTestId("win-pace").innerText()).toMatch(/On pace|Done/);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: See the week, month and year and drill down", async () => {
    const { page, close } = await focusOnPhone();
    await expect(page.getByTestId("crumbs").isVisible()).resolves.toBe(true);
    await page.getByTestId("crumb-week").click();
    const week = page.getByTestId("level-week");
    await week.waitFor();
    await expect(week.getByTestId("level-pace").isVisible()).resolves.toBe(true);
    await expect(week.getByTestId("strip-day").count()).resolves.toBe(7);
    // A window for the whole week holds a plan with no day.
    await (await mid(week.getByTestId("level-add-window"))).click();
    await page.getByTestId("span-sheet").getByTestId("span-title").fill("Ship the portfolio");
    await page.getByTestId("span-sheet").getByTestId("span-save").click();
    await expect(page.getByTestId("span-row").filter({ hasText: "Ship the portfolio" }).count()).resolves.toBe(1);
    // Up to the month and the year, then the phone's back gesture returns step by step.
    await page.getByTestId("crumb-month").click();
    await page.getByTestId("level-month").waitFor();
    await page.getByTestId("crumb-year").click();
    await page.getByTestId("level-year").waitFor();
    await expect(page.getByTestId("strip-month").count()).resolves.toBe(12);
    await page.goBack();
    await expect.poll(() => page.getByTestId("level-month").count()).toBe(1);
    // Drill down: a day in the month opens that day.
    await (await mid(page.getByTestId("strip-day").first())).click();
    await expect.poll(() => page.getByTestId("level-month").count()).toBe(0);
    await expect(page.getByTestId("view-windows").isVisible()).resolves.toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Clock in early or late to a scheduled window", async () => {
    const { page, close } = await focusOnPhone();
    await laterWindow(page, "17:30 to 19:30");
    // 17:00, half an hour early: shift the whole window.
    await page.clock.runFor(110 * 60_000);
    await top(page);
    const panel = page.getByTestId("clock-panel");
    await expect(panel.getAttribute("data-state")).resolves.toBe("soon");
    await panel.getByText("Shift the whole window").click();
    await panel.getByTestId("clock-in").click();
    await expect(page.getByTestId("win-live").innerText()).resolves.toMatch(/17:00–19:00/);
    // A second window set for 19:30; I am 20 minutes late and keep its end.
    await laterWindow(page, "19:30");
    await page.clock.runFor(170 * 60_000);
    await top(page);
    await expect.poll(() => page.getByTestId("clock-panel").getAttribute("data-state")).toBe("late");
    await expect(page.getByTestId("clock-skip").isVisible()).resolves.toBe(true);
    await page.getByTestId("clock-in").click();
    await expect(page.getByTestId("win-live").innerText()).resolves.toMatch(/19:50–21:30/);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Get reminded to clock in and to clock out", async () => {
    const { page, close } = await focusOnPhone();
    await laterWindow(page, "17:30 to 19:30");
    await page.clock.runFor(132 * 60_000); // 17:22
    await expect.poll(async () => (await notes(page)).join("\n")).toMatch(/starts in 10 min/);
    await page.clock.runFor(14 * 60_000); // 17:36
    await expect.poll(async () => (await notes(page)).join("\n")).toMatch(/not clocked in/);
    await top(page);
    await page.getByTestId("clock-in").click();
    await page.clock.runFor(120 * 60_000); // past 19:30
    await expect.poll(async () => (await notes(page)).join("\n")).toMatch(/clos|ends|ending/i);
    // The clock-in reminders can be turned off.
    await page.getByTestId("windows-settings-open").click();
    await expect(page.getByTestId("clock-remind").isChecked()).resolves.toBe(true);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Clock out or extend a window", async () => {
    const { page, close } = await focusOnPhone();
    await page.getByTestId("start-window").click();
    await page.getByTestId("start-go").click();
    await page.clock.runFor(110 * 60_000); // 17:00, 10 min left
    await top(page);
    await expect.poll(() => page.getByTestId("clock-panel").getAttribute("data-state")).toBe("wrapup");
    await page.getByTestId("extend-15").click();
    await expect(page.getByTestId("win-live").innerText()).resolves.toMatch(/15:10–17:25/);
    await page.getByTestId("clock-out").click();
    await expect(page.getByTestId("closeout").isVisible()).resolves.toBe(true);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: The Timeline tells the day as a story", async () => {
    const { page, close } = await focusOnPhone();
    await page.getByTestId("start-window").click();
    await page.getByTestId("start-go").click();
    await addPlan(page, "Draft the proposal 30m");
    await (await mid(page.getByRole("checkbox", { name: "Draft the proposal done" }))).check();
    await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Timeline" }).click();
    const story = page.getByTestId("tl-story");
    await expect(story.getByTestId("story-title").innerText()).resolves.not.toBe("");
    await expect(story.getByTestId("story-budget").innerText()).resolves.toMatch(/earned/);
    await expect(story.getByTestId("story-chapter").count()).resolves.toBeGreaterThan(0);
    await expect(story.getByTestId("story-river").innerText()).resolves.toMatch(/Window \d+ · 15:10/);
    await expect(story.getByTestId("story-budget").innerText()).resolves.toMatch(/30 min earned/);
    await story.getByRole("tab", { name: "Week", exact: true }).click();
    await expect(story.getByTestId("story-title").innerText()).resolves.not.toBe("");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Add a plan to the window I am in", async () => {
    const { page, close } = await focusOnPhone();
    await page.getByTestId("start-window").click();
    await page.getByTestId("start-title").fill("Deep work");
    await page.getByTestId("start-go").click();
    const input = page.getByRole("form", { name: "Add a plan" }).getByLabel("New plan");
    await expect(input.getAttribute("placeholder")).resolves.toMatch(/Add to Deep work/);
    await addPlan(page, "Outline chapter two");
    await expect(page.getByTestId("win-plan").filter({ hasText: "Outline chapter two" }).count()).resolves.toBeGreaterThan(0);
    await expect(page.getByTestId("window-row").filter({ hasText: "Deep work" }).innerText()).resolves.toMatch(/0\/1 done/);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });
});
