import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors, yesStarted } from "./helpers.ts";

afterAll(closeBrowser);

const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };

/** Phone-sized demo workspace on Plan → Windows at Wednesday 3 March 2027, 15:10. */
async function onPhone(blockWorker = false) {
  const ctx = await (await launch()).newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark", ...(blockWorker ? { serviceWorkers: "block" as const } : {}) });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e))); (page as unknown as { errors: string[] }).errors = errors;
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

/** Text that runs past the phone's right edge, named by where it is (empty when everything fits). */
const overflow = (page: Page) => page.evaluate(() => {
  const out: string[] = [];
  if (document.documentElement.scrollWidth > 390) out.push(`page ${document.documentElement.scrollWidth}`);
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const r = document.createRange(); r.selectNodeContents(n); const b = r.getBoundingClientRect();
    // What shows: clipped by any parent that hides overflow (a chip ending in "…").
    let right = b.right;
    for (let a = n.parentElement; a; a = a.parentElement) if (getComputedStyle(a).overflowX !== "visible") right = Math.min(right, a.getBoundingClientRect().right);
    if (b.width && right > 391) out.push(`${n.parentElement?.tagName.toLowerCase()}.${String(n.parentElement?.className)} [${n.parentElement?.closest("[data-testid]")?.getAttribute("data-testid")}] "${(n.textContent ?? "").slice(0, 30)}"`);
  }
  return out.slice(0, 6);
});

const SHOTS = process.env.NORTH_SHOTS;

describe("Plans running in several windows (slice 49)", () => {
  it("Scenario: Clock in to plans in several windows at once", async () => {
    const { page, close } = await onPhone();
    // A window now with a plan in it, clocked in.
    await startHour(page);
    await addPlan(page, "Write the report");
    await (await mid(page.getByTestId("win-plan").getByRole("button", { name: "Clock in to Write the report", exact: true }))).click();
    // A window later today with a plan in it.
    await (await mid(page.getByRole("button", { name: "Set a window 17:30 to 19:30" }))).click();
    await page.getByRole("dialog").waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" });
    const later = page.getByTestId("window-row").filter({ hasText: "17:30–19:30" });
    await (await mid(later.getByRole("button", { name: /^Add a plan to / }))).click();
    await addPlan(page, "Gym session");
    // Clock in to the later window's plan too: the first keeps running.
    const showLater = later.getByRole("button", { name: "Show 1 plan" });
    if (await showLater.count()) await (await mid(showLater)).click();
    await (await mid(later.getByRole("button", { name: "Clock in to Gym session", exact: true }))).click();
    await expect(page.getByRole("status").first().innerText()).resolves.toMatch(/1 other plan still running\. Clocked in to Gym session at 15:10, 2 h 20 min before|1 other plan still running\. Clocked in to Gym session/);
    await top(page);
    const run = page.getByTestId("running-now");
    await expect(run.innerText()).resolves.toMatch(/Running now · 2 plans/);
    await expect(run.getByTestId("running-item").evaluateAll((e) => e.map((x) => (x.querySelector(".ptext") as HTMLElement).innerText))).resolves.toEqual(["Write the report", "Gym session"]);
    await expect(later.getByTestId("row-complete").count()).resolves.toBe(1);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/49-running-two.png`, fullPage: true });
    // The first window ends: its running plan stays in it and keeps running; the later window stays open on its plan.
    await page.clock.runFor(70 * 60_000);
    await page.waitForTimeout(300);
    await top(page);
    await expect(run.getByTestId("running-item").count()).resolves.toBe(2);
    await expect(run.innerText()).resolves.toMatch(/Write the report[\s\S]*since 15:10 · 1 h 10 min/);
    const first = page.getByTestId("window-row").filter({ hasText: "15:10–16:10" });
    await expect(first.getByTestId("row-complete").count()).resolves.toBe(1);
    expect(await overflow(page)).toEqual([]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/49-after-end.png`, fullPage: true });
    // Clock out of one from Running now: the other keeps going.
    await run.getByRole("button", { name: "Complete Write the report" }).click();
    await yesStarted(page);
    await expect(run.getByTestId("running-item").count()).resolves.toBe(1);
    await expect(run.innerText()).resolves.toMatch(/Gym session/);
    await expect(later.getByTestId("row-complete").count()).resolves.toBe(1);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Ticking a running plan done clocks it out", async () => {
    const { page, close } = await onPhone();
    await startHour(page);
    for (const t of ["Window plan texts", "How I did math"]) await addPlan(page, t);
    for (const t of ["Window plan texts", "How I did math"]) await (await mid(page.getByTestId("win-plan").getByRole("button", { name: `Clock in to ${t}`, exact: true }))).click();
    await page.clock.runFor(5 * 60_000);
    // Tick one done with its checkbox, not the clock out button.
    await (await mid(page.getByRole("checkbox", { name: "Window plan texts done" }))).check();
    const row = page.getByTestId("win-plan").filter({ hasText: "Window plan texts" });
    await expect(row.locator(".pmeta").innerText()).resolves.toMatch(/^worked 15:10–15:15 · 5 min/);
    await expect(row.getByTestId("row-complete").count()).resolves.toBe(0);
    await top(page);
    await expect(page.getByTestId("win-clock").innerText()).resolves.toMatch(/on How I did math since 15:10/);
    // Running now (here: only in the live window, so the list is hidden) never shows a done plan.
    await expect(page.getByTestId("running-item").filter({ hasText: "Window plan texts" }).count()).resolves.toBe(0);
    // Untick and tick again: still not running.
    await (await mid(page.getByRole("checkbox", { name: "Window plan texts done" }))).uncheck();
    await expect(row.getByTestId("row-clock-in").count()).resolves.toBe(1);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });
});
