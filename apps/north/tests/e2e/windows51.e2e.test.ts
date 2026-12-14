import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors } from "./helpers.ts";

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

/** Start a window at `start` (hh:mm) for `len` ("1 h", "2 h"…), even when it overlaps. */
const startAt = async (page: Page, start: string, len = "1 h") => {
  await top(page);
  await page.getByTestId("start-window").click();
  const st = page.getByTestId("start-sheet");
  await st.getByTestId("start-time").fill(start);
  await st.getByRole("button", { name: len, exact: true }).click();
  return st;
};
const SHOTS = process.env.NORTH_SHOTS;
const tick = async (page: Page, min: number) => { await page.clock.runFor(min * 60_000); await page.waitForTimeout(200); };

describe("Overlapping windows (slice 51)", () => {
  it("Scenario: Overlapping windows are labelled, never blocked", async () => {
    const { page, close } = await onPhone();
    await startHour(page);                                   // 15:10–16:10
    await addPlan(page, "Write the report");
    // A second window from 15:40: named as an overlap while I type, and I can still start it.
    const st = await startAt(page, "15:40");
    await expect(st.getByTestId("overlap-note").innerText()).resolves.toMatch(/Overlaps Window 1 · 15:10 by 30 min[\s\S]*You can still save/);
    await expect(st.getByTestId("start-after").innerText()).resolves.toBe("Start at 16:10 instead");
    await st.getByTestId("start-go").click();
    const rows = page.getByTestId("window-row");
    await expect(rows.count()).resolves.toBe(2);
    await expect(rows.nth(0).getByTestId("overlap-label").innerText()).resolves.toMatch(/Overlaps Window 2 · 15:40 · 30 min/);
    await expect(rows.nth(1).getByTestId("overlap-label").innerText()).resolves.toMatch(/Overlaps Window 1 · 15:10 · 30 min/);
    // Back to back: under 15 minutes after a window is "close", not a clash.
    const st2 = await startAt(page, "16:45", "30 min");
    await expect(st2.getByTestId("overlap-note").innerText()).resolves.toMatch(/5 min after Window 2 · 15:40\. Close, not a problem/);
    await st2.getByTestId("start-go").click();
    await expect(page.getByTestId("window-row").filter({ hasText: "16:45–17:15" }).getByTestId("overlap-label").innerText()).resolves.toMatch(/5 min after/);
    expect(await overflow(page)).toEqual([]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/51-labels.png`, fullPage: true });
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Combine two overlapping windows", async () => {
    const { page, close } = await onPhone();
    await startHour(page);
    for (const t of ["Write the report", "Email the printer"]) await addPlan(page, t);
    await (await mid(page.getByTestId("win-plan").getByRole("button", { name: "Clock in to Write the report", exact: true }))).click();
    const st = await startAt(page, "15:40");
    await st.getByTestId("start-go").click();
    const second = page.getByTestId("window-row").filter({ hasText: "15:40–16:40" });
    await (await mid(second.getByRole("button", { name: /^Add a plan to / }))).click();
    await addPlan(page, "Gym session");
    await (await mid(page.getByTestId("window-row").first().getByTestId("combine-open"))).click();
    const sh = page.getByTestId("combine-sheet");
    await expect(sh.getByTestId("combine-into").innerText()).resolves.toBe("Window 1 · 15:10 · 15:10–16:40 · 3 plans");
    await expect(sh.getByTestId("combine-plans").innerText()).resolves.toMatch(/Write the report\s*· running since 15:10\s*Email the printer\s*Gym session\s*· from Window 2 · 15:40/);
    await expect(sh.getByTestId("combine-numbers").innerText()).resolves.toMatch(/Window time 1 h 30 min \(counted once\)\. 1 h 30 min still to do and 1 h 30 min left, so \+0 min of slack/);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/51-combine.png`, fullPage: true });
    await sh.getByTestId("combine-go").click();
    const rows = page.getByTestId("window-row");
    await expect(rows.count()).resolves.toBe(1);
    await expect(rows.first().innerText()).resolves.toMatch(/15:10–16:40 · 1\.5 h · 0\/3 done/);
    await expect(rows.first().getByTestId("win-plan").evaluateAll((e) => e.map((x) => (x.querySelector(".ptext") as HTMLElement).innerText))).resolves.toEqual(["Write the report", "Email the printer", "Gym session"]);
    await expect(rows.first().getByTestId("row-clock-out").count()).resolves.toBe(1);   // still running
    await expect(page.getByTestId("combine-undo").innerText()).resolves.toMatch(/Combined\. 1 plan moved into Window 1 · 15:10/);
    expect(await overflow(page)).toEqual([]);
    // Undo puts both back.
    await page.getByTestId("combine-undo-btn").click();
    await expect(rows.count()).resolves.toBe(2);
    // Keep both: the label stays, Combine goes.
    await (await mid(page.getByTestId("window-row").first().getByTestId("combine-open"))).click();
    await page.getByTestId("combine-keep").click();
    await expect(page.getByTestId("window-row").first().getByTestId("overlap-label").count()).resolves.toBe(1);
    await expect(page.getByTestId("combine-open").count()).resolves.toBe(0);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });
});
