import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors, yesStarted } from "./helpers.ts";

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
/** Clock in: no question first (slice 47: the 2-minute start is set when a plan is added). */
const clockInSkip = async (page: Page, button: Locator) => { void page; await button.click(); };
const top = (page: Page) => page.evaluate(() => window.scrollTo(0, 0));

describe("Focus windows, clock in and the Timeline story", () => {
  it("Scenario: Start a window from the current hour and name it", async () => {
    const { page, close } = await focusOnPhone();
    await page.clock.runFor(3 * 60_000); // 15:13: the current minute, not rounded
    await expect(page.getByTestId("start-window").innerText()).resolves.toBe("Start a window");
    await page.getByTestId("start-window").click();
    const st = page.getByTestId("start-sheet");
    await expect(st.getByTestId("start-time").inputValue()).resolves.toBe("15:13");
    await expect(st.getByTestId("start-preview").innerText()).resolves.toMatch(/^15:13–17:13 · from now, .+ time/);
    await expect(st.getByTestId("start-title").getAttribute("placeholder")).resolves.toMatch(/Window \d+ · 15:13/);
    await st.getByTestId("start-go").click();
    const live = page.getByTestId("win-live");
    await expect(live.innerText()).resolves.toMatch(/Window \d+ · 15:13[\s\S]*15:13–17:13/);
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
    // Slice 67: + Window opens the New window flow on this week; one week from its Monday.
    await (await mid(week.getByTestId("level-add-window"))).click();
    const nw = page.getByTestId("new-window");
    await nw.getByTestId("nw-day").first().click();
    await nw.getByTestId("nw-next").click();
    await nw.getByTestId("nw-unit-weeks").click();
    await nw.getByTestId("nw-name").fill("Ship the portfolio");
    await nw.getByTestId("nw-create").click();
    await page.getByTestId("window-page").waitFor();
    await page.keyboard.press("Escape");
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

  /** A 1 h window 15:00–16:00 started at 15:10, with two plans. */
  const hourWindow = async (page: Page) => {
    await page.getByTestId("start-window").click();
    const st = page.getByTestId("start-sheet");
    await st.getByTestId("start-time").fill("15:00");
    await st.getByRole("button", { name: "1 h", exact: true }).click();
    await expect(st.getByTestId("start-preview").innerText()).resolves.toMatch(/^15:00–16:00 · from 15:00/);
    await st.getByTestId("start-go").click();
    await addPlan(page, "Draft the brief");
    await addPlan(page, "Email the printer");
    await top(page);
  };

  it("Scenario: Clock in and out of a plan in a window", async () => {
    const { page, close } = await focusOnPhone();
    await hourWindow(page);
    // Clock in to the plan to do now: 10 min late, 50 min left.
    const focus = page.getByTestId("win-focus");
    await expect(focus.innerText()).resolves.toMatch(/Draft the brief/);
    await clockInSkip(page, focus.getByTestId("plan-clock-in"));
    await expect(page.getByTestId("windows-msg").innerText()).resolves.toBe("Clocked in to Draft the brief at 15:10, 10 min late. 50 min left before you clock out at 16:00.");
    await expect(page.getByTestId("plan-clocked").innerText()).resolves.toMatch(/Clocked in 15:10/);
    // Clock in to the other plan from its row as well: both run (owner 2026-12-14: several plans at once).
    await clockInSkip(page, await mid(page.getByRole("button", { name: "Clock in to Email the printer" })));
    await expect(page.getByTestId("windows-msg").innerText()).resolves.toMatch(/^1 other plan still running\. Clocked in to Email the printer/);
    await expect(page.getByTestId("row-complete").count()).resolves.toBe(2);
    await expect(page.getByRole("checkbox", { name: "Draft the brief done" }).isChecked()).resolves.toBe(false);
    // Clock out when done: it is done at that minute.
    await page.clock.runFor(15 * 60_000);
    await (await mid(page.getByRole("button", { name: "Complete Email the printer" }))).click();
    await yesStarted(page);
    await expect(page.getByRole("checkbox", { name: "Email the printer done" }).isChecked()).resolves.toBe(true);
    await expect(page.getByTestId("windows-msg").innerText()).resolves.toMatch(/^Email the printer complete at 15:25\./);
    // The first plan is still running.
    await expect(page.getByTestId("win-plan").getByRole("button", { name: "Complete Draft the brief" }).count()).resolves.toBe(1);
    // Plans can be hidden while one runs; the running plan stays in view to pause or finish (owner 2026-12-17).
    const row = page.getByTestId("window-row").filter({ has: page.getByRole("button", { name: "Complete Draft the brief" }) });
    const shown = () => row.locator("[data-plan-id]").count();
    const all = await shown();
    expect(all).toBeGreaterThan(1);
    await expect(row.getByTestId("plans-toggle").innerText()).resolves.toBe("Hide plans");
    await (await mid(row.getByTestId("plans-toggle"))).click();
    await expect.poll(shown).toBe(1);
    await expect(row.getByRole("button", { name: "Complete Draft the brief" }).count()).resolves.toBe(1);
    await expect(row.getByTestId("plans-toggle").innerText()).resolves.toBe(`Show all ${all} plans`);
    await row.getByTestId("plans-toggle").click();
    await expect.poll(shown).toBe(all);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Get reminded to clock in and to clock out", async () => {
    const { page, close } = await focusOnPhone();
    await laterWindow(page, "17:30 to 19:30");
    await addPlan(page, "Prepare the slides 18:00");
    await page.clock.runFor(132 * 60_000); // 17:22
    await expect.poll(async () => (await notes(page)).join("\n")).toMatch(/starts in 10 min/);
    await page.clock.runFor(14 * 60_000); // 17:36
    await expect.poll(async () => (await notes(page)).join("\n")).toMatch(/not clocked in/);
    await top(page);
    await clockInSkip(page, page.getByTestId("win-focus").getByTestId("plan-clock-in"));
    const before = (await notes(page)).length;
    await page.clock.runFor(30 * 60_000);
    expect((await notes(page)).slice(before).join("\n")).not.toMatch(/not clocked in/);
    await page.clock.runFor(90 * 60_000); // past 19:30
    await expect.poll(async () => (await notes(page)).join("\n")).toMatch(/clos|ends|ending/i);
    // The clock-in reminders can be turned off.
    await page.getByTestId("windows-settings-open").click();
    await expect(page.getByTestId("clock-remind").isChecked()).resolves.toBe(true);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: The window shows when I clocked in and out and the time won", async () => {
    const { page, close } = await focusOnPhone();
    await hourWindow(page);
    await clockInSkip(page, page.getByTestId("win-focus").getByTestId("plan-clock-in"));
    await page.clock.runFor(15 * 60_000);
    await page.getByTestId("win-focus").getByTestId("plan-complete").click();
    await yesStarted(page);
    await clockInSkip(page, page.getByTestId("win-focus").getByTestId("plan-clock-in"));
    await expect(page.getByTestId("win-clock").innerText()).resolves.toBe("Clocked in 15:10 · 10 min late · on Email the printer since 15:25 · 1 show-up");
    await page.clock.runFor(15 * 60_000);
    await page.getByTestId("win-focus").getByTestId("plan-complete").click();
    await yesStarted(page);
    await expect(page.getByTestId("win-clock").innerText()).resolves.toBe("Clocked in 15:10 · 10 min late · out 15:40 · 20 min early · 20 min won · 2 show-ups");
    await expect(page.getByTestId("dash-won").innerText()).resolves.toBe("20 min");
    await expect(page.getByTestId("dash-showups").innerText()).resolves.toBe("2");
    // Near the end the window can still be extended.
    await page.clock.runFor(10 * 60_000);
    await top(page);
    await page.getByTestId("extend-15").click();
    await expect(page.getByTestId("win-live").innerText()).resolves.toMatch(/15:00–16:15/);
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
