import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors, yesStarted } from "./helpers.ts";

afterAll(closeBrowser);

const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };

/** Phone-sized demo workspace on Plan → Windows at Wednesday 3 March 2027, 15:10, with a running clock and a notification recorder. */
async function onPhone() {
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
const top = (page: Page) => page.evaluate(() => window.scrollTo(0, 0));
/** Add a plan; `starter`: true takes the first idea, a string picks that idea. */
const addPlan = async (page: Page, text: string, starter?: true | string) => {
  const f = page.getByRole("form", { name: "Add a plan" });
  await (await mid(f.getByLabel("New plan"))).fill(text);
  if (starter) {
    await f.getByTestId("qa-starter-add").click();
    const ideas = f.getByTestId("qa-starter-idea");
    await (starter === true ? ideas.first() : ideas.getByText(starter, { exact: true })).click();
  }
  await f.getByRole("button", { name: "Add", exact: true }).click();
};
/** Start a 1 h window now, taking the plan from the tray when it is there. */
const startWith = async (page: Page, plan?: string) => {
  await top(page);
  await page.getByTestId("start-window").click();
  const st = page.getByTestId("start-sheet");
  await st.getByRole("button", { name: "1 h", exact: true }).click();
  if (plan && await st.getByRole("checkbox", { name: plan }).count()) await st.getByRole("checkbox", { name: plan }).check();
  await st.getByTestId("start-go").click();
  await top(page);
};
const focus = (page: Page) => page.getByTestId("win-focus");
/** Clock in, run the ring out, keep going, clock out done: one show-up and the plan done. */
const showUpAndFinish = async (page: Page) => {
  await focus(page).getByTestId("plan-clock-in").click();
  await page.getByTestId("ring-card").waitFor();
  await page.clock.runFor(125_000);
  await page.getByTestId("showed-up").getByTestId("keep-going").click();
  await focus(page).getByTestId("plan-complete").click();
  await yesStarted(page);
};

describe("The 2-minute start", () => {
  it("Scenario: Set a 2-minute start when I add a plan", async () => {
    const { page, close } = await onPhone();
    await startWith(page);
    const f = page.getByRole("form", { name: "Add a plan" });
    await (await mid(f.getByLabel("New plan"))).fill("Write the newsletter");
    await f.getByTestId("qa-starter-add").click();
    await expect(f.getByTestId("qa-starter-idea").count()).resolves.toBe(3);
    await f.getByTestId("qa-starter-idea").getByText("Write one sentence", { exact: true }).click();
    await expect(f.getByTestId("qa-starter-input").inputValue()).resolves.toBe("Write one sentence");
    await f.getByRole("button", { name: "Add", exact: true }).click();
    await expect(f.getByTestId("qa-starter-field").count()).resolves.toBe(0);
    await addPlan(page, "Book the dentist");
    await top(page);
    await expect(focus(page).getByTestId("starter-line").innerText()).resolves.toMatch(/2-minute start: Write one sentence/);
    // Clock in goes straight to the ring: nothing to answer first.
    await focus(page).getByTestId("plan-clock-in").click();
    await expect(page.getByTestId("starter-sheet").count()).resolves.toBe(0);
    await expect(page.getByTestId("ring-card").innerText()).resolves.toMatch(/Just start[\s\S]*Write one sentence[\s\S]*2:00/);
    await page.getByTestId("ring-skip").click();
    // A plan without one just clocks in.
    await (await mid(page.getByTestId("win-plan").getByRole("button", { name: "Clock in to Book the dentist" }))).click();
    await expect(page.getByTestId("starter-sheet").count()).resolves.toBe(0);
    await expect(page.getByTestId("windows-msg").innerText()).resolves.toMatch(/Clocked in to Book the dentist/);
    await expect(page.getByTestId("ring-card").count()).resolves.toBe(0);
    // One can still be added later from the plan's details.
    await (await mid(page.getByTestId("win-plan").filter({ hasText: "Book the dentist" }).locator(".win-plan-main"))).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByTestId("sheet-starter-input").fill("Find the number");
    await sheet.locator('button[type="submit"]').click();
    await (await mid(page.getByTestId("win-plan").filter({ hasText: "Book the dentist" }).locator(".win-plan-main"))).click();
    await expect(page.getByRole("dialog").getByTestId("sheet-starter-input").inputValue()).resolves.toBe("Find the number");
    await page.keyboard.press("Escape");
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Show up with the 2-minute ring", async () => {
    const { page, close } = await onPhone();
    await startWith(page);
    await addPlan(page, "Write the newsletter", true);
    await top(page);
    await focus(page).getByTestId("plan-clock-in").click();
    const ring = page.getByTestId("ring-card");
    // Only the first step and the ring on screen.
    await expect(page.getByTestId("win-focus").count()).resolves.toBe(0);
    await expect(ring.getByTestId("ring-left").textContent()).resolves.toBe("2:00");
    await page.clock.runFor(72_000);
    await expect.poll(() => ring.getByTestId("ring-left").textContent()).toBe("0:48");
    await page.clock.runFor(50_000);
    const card = page.getByTestId("showed-up");
    await expect(card.innerText()).resolves.toMatch(/You showed up[\s\S]*Write the newsletter/);
    await expect(card.locator(".wd.on").count()).resolves.toBe(1);
    await expect.poll(async () => (await page.evaluate(() => (window as unknown as { __notes: string[] }).__notes)).join("\n")).toMatch(/You showed up/);
    // Keep going: the clock still runs.
    await card.getByTestId("keep-going").click();
    await expect(focus(page).getByTestId("plan-clocked").innerText()).resolves.toMatch(/Clocked in 15:10/);
    await expect(page.getByTestId("dash-showups").innerText()).resolves.toBe("1");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Stop at two minutes and it still counts", async () => {
    const { page, close } = await onPhone();
    await startWith(page);
    await addPlan(page, "Write the newsletter", true);
    await top(page);
    await focus(page).getByTestId("plan-clock-in").click();
    await page.clock.runFor(125_000);
    await page.getByTestId("showed-up").getByTestId("stop-here").click();
    await yesStarted(page);
    await expect(page.getByTestId("windows-msg").innerText()).resolves.toMatch(/Not complete: it stays in the window\. Today's show-up counts\./);
    await page.getByTestId("stop-note").getByTestId("stop-later").click();   // the stop note (slice 63)
    await expect(page.getByRole("checkbox", { name: "Write the newsletter done" }).isChecked()).resolves.toBe(false);
    await expect(focus(page).getByTestId("plan-clock-in").isVisible()).resolves.toBe(true);
    await expect(page.getByTestId("win-clock").innerText()).resolves.toMatch(/1 show-up/);
    await expect(page.getByTestId("dash-showups").innerText()).resolves.toBe("1");
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Unlock the next level after five show-ups", async () => {
    const { page, close } = await onPhone();
    await startWith(page);
    await addPlan(page, "Write the newsletter every day", true);
    await top(page);
    await expect(focus(page).innerText()).resolves.toMatch(/Level 1 · 2 min/);
    await focus(page).getByTestId("plan-clock-in").click();
    await page.clock.runFor(125_000);
    await page.getByTestId("showed-up").getByTestId("keep-going").click();
    await focus(page).getByTestId("plan-complete").click();
    await yesStarted(page);
    // Four more days, one show-up each: the level carries to each repeat.
    for (let d = 2; d <= 5; d++) {
      await page.clock.fastForward("23:55:00");
      await startWith(page, "Write the newsletter");
      await expect(focus(page).getByTestId("plan-clock-in").innerText()).resolves.toBe("▶ Start · 2-min start");
      if (d === 5) await expect.poll(() => focus(page).getByTestId("plan-clock-in").count()).toBe(1);
      await showUpAndFinish(page);
    }
    await expect(page.getByTestId("showed-up").count()).resolves.toBe(0);
    // Day 6: unlocked.
    await page.clock.fastForward("23:55:00");
    await startWith(page, "Write the newsletter");
    const unlock = page.getByTestId("unlock-card");
    await expect(unlock.innerText()).resolves.toMatch(/Unlocked · 5 show-ups this week[\s\S]*Level 2/);
    await unlock.getByTestId("level-up").click();
    await expect(focus(page).innerText()).resolves.toMatch(/Level 2 · 10 min/);
    await expect(focus(page).getByTestId("plan-clock-in").innerText()).resolves.toBe("▶ Start · 10-min start");
    await focus(page).getByTestId("plan-clock-in").click();
    await expect(page.getByTestId("ring-card").getByTestId("ring-left").textContent()).resolves.toBe("10:00");
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Never miss twice", async () => {
    const { page, close } = await onPhone();
    await startWith(page);
    await addPlan(page, "Write the newsletter every day", true);
    await top(page);
    await focus(page).getByTestId("plan-clock-in").click();
    await page.clock.runFor(125_000);
    await page.getByTestId("showed-up").getByTestId("keep-going").click();
    await focus(page).getByTestId("plan-complete").click();
    await yesStarted(page);
    // Thursday slips by; Friday NORTH asks about Thursday's unfinished plan: move it to today.
    await page.clock.fastForward("47:55:00");
    const ask = page.getByRole("dialog");
    await ask.getByRole("combobox", { name: "Where should Write the newsletter go" }).selectOption("today");
    await ask.getByRole("button", { name: /^Apply/ }).click();
    await startWith(page, "Write the newsletter");
    await expect(focus(page).getByTestId("never-miss").innerText()).resolves.toMatch(/Never miss twice\. Yesterday slipped\. Just 2 minutes today: Open the newsletter and write one sentence\./);
    await expect(focus(page).getByTestId("plan-clock-in").innerText()).resolves.toBe("▶ Start · 2-min start");
    expect(pageErrors(page)).toEqual([]);
    await close();
  });
});
