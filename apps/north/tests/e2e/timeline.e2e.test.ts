import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

// Synthetic demo workspace only.
async function open(phone: boolean) {
  const ctx = await (await launch()).newContext(phone
    ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" }
    : { viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.clock.setFixedTime(new Date("2027-03-03T09:10:00"));   // a Wednesday; Monday is March 1
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  await page.goto(baseURL() + "/#/plan");
  await page.getByTestId("view-windows").waitFor();
  // Plan Monday of this week in Windows, the same way the owner does.
  await page.getByRole("button", { name: "Previous day" }).click();
  await page.getByRole("button", { name: "Previous day" }).click();
  const f = page.getByRole("form", { name: "Add a plan" });
  for (const line of ["Call landlord by 09:00", "Gym by 07:00"]) { await f.getByLabel("New plan").fill(line); await f.getByRole("button", { name: "Add", exact: true }).click(); }
  await page.getByTestId("tray-item").filter({ hasText: "Call landlord" }).click();
  await page.getByTestId("place-sheet").getByRole("button", { name: /Details, reminders and day/ }).click();
  await page.getByLabel("Notes").fill("Ask about subletting May to June");
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Timeline" }).click();
  await page.getByTestId("view-timeline").waitFor();
  // Timeline opens on the Now / Next / Later board (slice 40); List shows these scales.
  if ((await page.getByTestId("tl-view").innerText()) === "List") await page.getByTestId("tl-view").click();
  return { page, errors, close: () => ctx.close() };
}
const note = (page: Page, text: string) => page.getByTestId("tl-note").filter({ hasText: text }).first();
const scale = (page: Page, s: string) => page.getByRole("group", { name: "Timeline scale" }).getByRole("button", { name: s }).click();

describe("Plan timeline (slice 38)", () => {
  it("Scenario: See every plan by day, week, month and year and tap one for its details", async () => {
    const { page, errors, close } = await open(true);
    // Week: one board, all seven days, no separate page per date.
    await page.getByTestId("tl-week").waitFor();
    await expect(page.getByTestId("tl-week").locator("section").count()).resolves.toBe(7);
    await expect(note(page, "Call landlord").isVisible()).resolves.toBe(true);
    // Tap a note: what it entails, when, reminders and status, and the status can change here.
    await note(page, "Call landlord").click();
    const d = page.getByTestId("tl-details");
    await expect(d.innerText()).resolves.toMatch(/Status[\s\S]*Committed[\s\S]*by 09:00[\s\S]*Reminders[\s\S]*At the time[\s\S]*Ask about subletting/);
    await d.getByRole("button", { name: /In progress/ }).click();
    await expect(d.getByRole("button", { name: /In progress/ }).getAttribute("aria-pressed")).resolves.toBe("true");
    await page.keyboard.press("Escape");
    await expect(note(page, "Call landlord").getAttribute("aria-label")).resolves.toMatch(/In progress/);
    // Month and year: the same plans on the calendar and in the month summary.
    await scale(page, "Month");
    await page.getByTestId("tl-month").waitFor();
    await expect(note(page, "Call landlord").count()).resolves.toBe(1);
    await scale(page, "Year");
    await page.getByTestId("tl-year").waitFor();
    await expect(page.getByTestId("tl-year").locator("section").count()).resolves.toBe(12);
    await expect(note(page, "Gym").count()).resolves.toBe(1);
    // Day: the same plans, one day.
    await scale(page, "Day");
    await page.getByTestId("tl-day").waitFor();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
    await close();
  });

  it("Scenario: Hover a note on the laptop to see its details", async () => {
    const { page, errors, close } = await open(false);
    await page.getByTestId("tl-week").waitFor();
    await note(page, "Call landlord").hover();
    const peek = page.getByTestId("tl-peek");
    await peek.waitFor();
    await expect(peek.innerText()).resolves.toMatch(/Committed[\s\S]*by 09:00[\s\S]*Ask about subletting/);
    await page.mouse.move(5, 5);
    await expect(peek.count()).resolves.toBe(0);
    // Edit in Windows opens that day where it is planned.
    await note(page, "Call landlord").click();
    await page.getByTestId("tl-details").getByRole("button", { name: "Edit in Windows" }).click();
    await expect(page.getByTestId("windows-date").innerText()).resolves.toMatch(/Mon Mar 1/);
    expect(errors).toEqual([]);
    await close();
  });

  it("Scenario: See now, next and later on one board, and place plans with no window", async () => {
    const ctx = await (await launch()).newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" });
    ctx.setDefaultTimeout(20_000);
    const page = await ctx.newPage();
    const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
    await page.clock.setFixedTime(new Date("2027-03-03T09:10:00"));
    await page.goto(baseURL() + "/");
    await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
    await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
    await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
    await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
    await page.goto(baseURL() + "/#/plan");
    await page.getByTestId("view-windows").waitFor();
    // A plan for today with no window.
    const f = page.getByRole("form", { name: "Add a plan" });
    await f.getByLabel("New plan").fill("Call the bank");
    await f.getByRole("button", { name: "Add", exact: true }).click();
    await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Timeline" }).click();
    // The board: Now, Next and Later on one screen, no scrolling to find them.
    const lanes = page.getByTestId("tl-lanes");
    await lanes.waitFor();
    for (const id of ["lane-now", "lane-next", "lane-later"]) await expect(page.getByTestId(id).isVisible()).resolves.toBe(true);
    await expect(page.getByTestId("lane-now").innerText()).resolves.toMatch(/No windows yet today/);
    await expect(page.getByTestId("lane-unplaced").innerText()).resolves.toMatch(/1 plan has no window\. They go into a 2 h window at 09:30\./);
    await expect(page.getByTestId("lane-day").count()).resolves.toBe(6);
    // Assign places it now.
    await page.getByTestId("lane-unplaced").getByRole("button", { name: "Assign" }).click();
    await expect(page.getByTestId("lane-window").first().innerText()).resolves.toMatch(/09:30–11:30[\s\S]*Call bank[\s\S]*0\/1 done/);
    await expect(page.getByTestId("lane-unplaced").count()).resolves.toBe(0);
    // Later: an idea with no date, then given a day.
    await page.getByLabel("Add for later").fill("Renew passport");
    await page.getByTestId("lane-later").getByRole("button", { name: "Add" }).click();
    await page.getByTestId("later-chip").filter({ hasText: "Renew passport" }).click();
    await page.getByTestId("tl-plan-day").fill("2027-03-05");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("later-chip").filter({ hasText: "Renew passport" }).count()).resolves.toBe(0);
    await expect(page.getByTestId("lane-day").filter({ hasText: "Mar 5" }).innerText()).resolves.toMatch(/1 plan/);
    // A day tile opens that day in Windows to plan it.
    await page.getByTestId("lane-day").filter({ hasText: "Mar 5" }).click();
    await expect(page.getByTestId("windows-date").innerText()).resolves.toMatch(/Fri Mar 5/);
    await expect(page.getByTestId("windows-tray").innerText()).resolves.toMatch(/Renew passport/);
    // The list is one tap away.
    await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Timeline" }).click();
    await page.getByTestId("tl-view").click();
    await page.getByRole("group", { name: "Timeline scale" }).waitFor();
    expect(errors).toEqual([]);
    await ctx.close();
  });
});

