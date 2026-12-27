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
const startHour = async (page: Page) => {
  await top(page);
  await page.getByTestId("start-window").click();
  const st = page.getByTestId("start-sheet");
  await st.getByRole("button", { name: "1 h", exact: true }).click();
  await st.getByTestId("start-go").click();
  await top(page);
};
const addPlan = async (page: Page, text: string) => {
  const f = page.getByRole("form", { name: "Add a plan" });
  await (await mid(f.getByLabel("New plan"))).fill(text);
  await f.getByRole("button", { name: "Add", exact: true }).click();
};

const SHOTS = process.env.NORTH_SHOTS;
const PLAN = "Write the quarterly report";

async function stopComplete(phone: boolean, part: "stop" | "complete") {
  const { page, errors, close } = await onDevice(phone);
  const tag = phone ? "phone" : "desktop";
  await startHour(page);
  await addPlan(page, PLAN);
  const row = page.getByTestId("win-plan").filter({ hasText: PLAN });
  const meta = () => row.locator(".pmeta").innerText();
  // Start, work 30 minutes, then Stop: not Complete.
  await (await mid(row.getByRole("button", { name: `Clock in to ${PLAN}`, exact: true }))).click();
  await expect.poll(() => row.getByTestId("row-stop").count()).toBe(1);
  expect(await row.getByTestId("row-complete").count()).toBe(1);
  await page.clock.runFor(30 * 60_000);
  await (await mid(row.getByTestId("row-stop"))).click();
  await yesStarted(page);
  const note = page.getByTestId("stop-note");
  await note.waitFor();
  expect(await note.getByTestId("stop-note-head").innerText()).toMatch(/Write the quarterly report\s*Worked 15:10–15:40 · 30 min\. Leave a note so you know where to pick up\./);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/s63-${tag}-note.png` });

  if (part === "stop") {
    // Later: the plan is not crossed out and the row keeps reminding.
    await note.getByTestId("stop-later").click();
    await expect.poll(() => note.count()).toBe(0);
    expect(await page.getByTestId("windows-msg").innerText()).toMatch(/tap it later to add a note/);
    expect(await row.getAttribute("class")).not.toMatch(/\bdone\b/);
    expect(await row.getByRole("checkbox").isChecked()).toBe(false);
    expect(await meta()).toMatch(/^worked 15:10–15:40 · 30 min/);
    expect(await row.getByTestId("stop-remind").innerText()).toBe("⏸ Stopped 15:40, not complete · add a note 📝");
    expect(await row.getByTestId("row-clock-in").getAttribute("title")).toBe("Resume");
    // Add the note: why, what is next and when it should be complete.
    await (await mid(row.getByTestId("row-note"))).click();
    await note.waitFor();
    await note.getByRole("button", { name: "Blocked", exact: true }).click();
    await note.getByTestId("stop-next").fill("Ask Sam for the numbers");
    await note.getByTestId("stop-by-time").fill("16:00");
    await note.getByTestId("stop-save").click();
    await expect.poll(() => note.count()).toBe(0);
    expect(await row.getByTestId("stop-remind").count()).toBe(0);
    expect(await row.getByTestId("stop-note-line").innerText()).toBe("⏸ Blocked · next: Ask Sam for the numbers · complete by Today 16:00");
    expect(await meta()).toBe("worked 15:10–15:40 · 30 min · by 16:00");
    if (SHOTS) { await mid(row); await page.screenshot({ path: `${SHOTS}/s63-${tag}-row.png` }); }
    // The plan sheet keeps the work log.
    await (await mid(row.locator(".win-plan-main"))).click();
    const log = page.getByTestId("work-log");
    await log.waitFor();
    expect(await page.getByRole("group", { name: "Status" }).getByRole("radio", { name: "In progress" }).isChecked()).toBe(true);
    expect(await log.innerText()).toMatch(/Work log · 30 min worked\s*15:10–15:40 · 30 min\s*⏸ Blocked · next: Ask Sam for the numbers · complete by Today 16:00/);
    await page.keyboard.press("Escape");
  } else {
    await note.getByRole("button", { name: "Interrupted", exact: true }).click();
    await note.getByTestId("stop-save").click();
    await expect.poll(() => note.count()).toBe(0);
    // Resume 20 minutes later, work 5 more, then Complete: only now is it crossed out.
    await page.clock.runFor(20 * 60_000);
    await (await mid(row.getByRole("button", { name: `Clock in to ${PLAN}`, exact: true }))).click();
    await expect.poll(() => meta()).toMatch(/^● in 16:00 · 2 sessions · 30 min worked/);
    expect(await row.getByTestId("stop-note-line").count()).toBe(0);
    await page.clock.runFor(5 * 60_000);
    await (await mid(row.getByTestId("row-complete"))).click();
    await yesStarted(page);
    await expect.poll(() => row.getAttribute("class")).toMatch(/\bdone\b/);
    expect(await row.getByRole("checkbox").isChecked()).toBe(true);
    expect(await page.getByTestId("windows-msg").innerText()).toMatch(/^Write the quarterly report complete at 16:05\. Window 1 · 15:10: Clocked in 15:10 · on time · out 16:05/);
    // The first session counts too: 35 minutes worked is not "faster" than the 30 planned; it finished 5 minutes early.
    expect(await row.getByTestId("plan-early").innerText()).toBe("✓ 5 min early");
    expect(await meta()).toMatch(/^2 sessions · 35 min worked/);
    expect(await row.getByTestId("row-note").count()).toBe(0);
    if (SHOTS) { await mid(row); await page.screenshot({ path: `${SHOTS}/s63-${tag}-done.png` }); }
    await (await mid(row.locator(".win-plan-main"))).click();
    const log = page.getByTestId("work-log");
    await log.waitFor();
    expect(await log.getByTestId("work-session").allInnerTexts()).toEqual(["15:10–15:40 · 30 min\n⏸ Interrupted", "16:00–16:05 · 5 min"]);
    await page.keyboard.press("Escape");
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(phone ? 390 : 1280);
  expect(errors).toEqual([]);
  await close();
}

describe("slice 63: start, stop and complete a plan", () => {
  for (const phone of [true, false]) {
    const d = phone ? "phone" : "desktop";
    it(`Scenario: Stop a plan without completing it and leave a note (${d})`, async () => { await stopComplete(phone, "stop"); });
    it(`Scenario: Complete a plan to cross it out, and resume a stopped one (${d})`, async () => { await stopComplete(phone, "complete"); });
  }
});
