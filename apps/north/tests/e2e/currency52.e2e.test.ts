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

describe("Time as currency (slice 52)", () => {
  it("Scenario: See what's planned, done and left in minutes", async () => {
    const { page, close } = await onPhone();
    await startHour(page);
    await addPlan(page, "Email the printer 20m");
    await top(page);
    const w = page.getByTestId("wallet");
    await expect(w.getByTestId("wallet-planned").innerText()).resolves.toMatch(/min|h/);
    await expect(w.getByTestId("wallet-left").innerText()).resolves.toMatch(/min|h/);
    await w.getByRole("button", { name: /planned/ }).click();
    await expect(w.getByTestId("wallet-why").innerText()).resolves.toMatch(/Window 1 · 15:10: 1 h left, 20 min of work, slack \+40 min/);
    expect(await overflow(page)).toEqual([]);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Earn free time by finishing a window early", async () => {
    const { page, close } = await onPhone();
    await startHour(page);                                   // 15:10–16:10
    await addPlan(page, "Email the printer 20m");
    await top(page);
    const w = page.getByTestId("wallet");
    await expect(w.getByTestId("offer-text").innerText()).resolves.toMatch(/^Finish this window's plans by 15:30 and earn (40|50) min$/);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/52-offer.png`, fullPage: true });
    await w.getByTestId("offer-yes").click();
    const rs = page.getByTestId("reward-sheet");
    await rs.getByRole("button", { name: "Walk outside" }).click();
    await rs.getByTestId("reward-go").click();
    await expect(w.getByTestId("wallet-race").innerText()).resolves.toMatch(/Racing: finish Window 1 · 15:10 by 15:30 for \+(40|50) min · Walk outside 15:30–16:(10|20), locked/);
    const reward = page.getByTestId("window-row").filter({ hasText: "Walk outside" });
    await expect(reward.getByTestId("reward-label").innerText()).resolves.toBe("Locked · unlocks when Window 1 · 15:10 is done");
    expect(await overflow(page)).toEqual([]);
    // Done at 15:20: 50 min freed × the rate, capped at 60; the walk moves to 15:20 and unlocks.
    await tick(page, 10);
    await (await mid(page.getByRole("checkbox", { name: "Email the printer done" }))).check();
    await top(page);
    await expect(w.getByTestId("wallet-earned").innerText()).resolves.toMatch(/✓ (50|60) min earned in Window 1 · 15:10 · Walk outside 15:20–16:(10|20) unlocked\./);
    await expect(reward.getByTestId("reward-label").innerText()).resolves.toMatch(/^Earned · (50|60) min, enjoy$/);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/52-earned.png`, fullPage: true });
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Finish late and earn what you freed", async () => {
    const { page, close } = await onPhone();
    await startHour(page);
    await addPlan(page, "Email the printer 20m");
    await top(page);
    const w = page.getByTestId("wallet");
    await w.getByTestId("offer-yes").click();
    await page.getByTestId("reward-sheet").getByTestId("reward-go").click();
    // Done at 15:55, after the 15:30 target: 15 min freed, still earned.
    await tick(page, 45);
    await (await mid(page.getByRole("checkbox", { name: "Email the printer done" }))).check();
    await top(page);
    await expect(w.getByTestId("wallet-earned").innerText()).resolves.toMatch(/✓ (15|18) min earned in Window 1 · 15:10 · Walk outside 15:55–16:(10|13) unlocked\./);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Keep earned time in the bank and use it later", async () => {
    const { page, close } = await onPhone();
    await startHour(page);
    await addPlan(page, "Email the printer 20m");
    await top(page);
    const w = page.getByTestId("wallet");
    const bank0 = await w.getByTestId("wallet-bank").innerText();
    await w.getByTestId("offer-yes").click();
    await page.getByTestId("reward-sheet").getByTestId("reward-bank").check();
    await page.getByTestId("reward-sheet").getByTestId("reward-go").click();
    await expect(w.getByTestId("wallet-race").innerText()).resolves.toMatch(/into your bank/);
    await (await mid(page.getByRole("checkbox", { name: "Email the printer done" }))).check();
    await top(page);
    await expect(w.getByTestId("wallet-earned").innerText()).resolves.toMatch(/earned in Window 1 · 15:10 · in your bank\./);
    await expect(w.getByTestId("wallet-bank").innerText()).resolves.not.toBe(bank0);
    // Use 20 minutes of it at 18:00.
    await w.getByTestId("spend-open").click();
    const sp = page.getByTestId("spend-sheet");
    await sp.getByRole("button", { name: "Read" }).click();
    await sp.getByTestId("spend-minutes").fill("20");
    await sp.getByTestId("spend-at").fill("18:00");
    await sp.getByTestId("spend-go").click();
    const row = page.getByTestId("window-row").filter({ hasText: "18:00–18:20" });
    await expect(row.getByTestId("reward-label").innerText()).resolves.toBe("From your time bank · 20 min");
    expect(await overflow(page)).toEqual([]);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: End the day with a summary", async () => {
    const { page, close } = await onPhone();
    await startHour(page);
    await addPlan(page, "Email the printer 20m");
    await addPlan(page, "Call Sam 20m");
    await (await mid(page.getByRole("checkbox", { name: "Email the printer done" }))).check();
    await tick(page, 65);                                    // 16:15: the day's only window has ended
    await top(page);
    const d = page.getByTestId("day-end");
    await expect(d.getByTestId("day-end-head").innerText()).resolves.toMatch(/of .* done/);
    await expect(d.getByTestId("day-end-next").innerText()).resolves.toMatch(/The one thing left, Call Sam, rolls on|unfinished plans roll on/);
    await expect(page.getByTestId("wallet").count()).resolves.toBe(0);
    expect(await overflow(page)).toEqual([]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/52-dayend.png`, fullPage: true });
    await d.getByTestId("day-end-tomorrow").click();
    await expect(page.getByTestId("windows-date").innerText()).resolves.toMatch(/Thu/);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });
});
