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

/** Start a window at `start` (hh:mm) for an hour, even when it overlaps. */
const startAt = async (page: Page, start: string) => {
  await top(page);
  await page.getByTestId("start-window").click();
  const st = page.getByTestId("start-sheet");
  await st.getByTestId("start-time").fill(start);
  await st.getByRole("button", { name: "1 h", exact: true }).click();
  await st.getByTestId("start-go").click();
  await top(page);
};
const tick = async (page: Page, min: number) => { await page.clock.runFor(min * 60_000); await page.waitForTimeout(250); };
const row = (page: Page, span: string) => page.getByTestId("window-row").filter({ hasText: span });
const SHOTS = process.env.NORTH_SHOTS;

async function plansMoveOn(phone: boolean) {
  const { page, close } = await onDevice(phone);
  const errors = (page as unknown as { errors: string[] }).errors;
  // Window A 15:10–16:10 with a plan; window B 15:40–16:40 overlaps it.
  await startHour(page);
  await addPlan(page, "Reactivate membership");
  await startAt(page, "15:40");
  const A = row(page, "15:10–16:10"), B = row(page, "15:40–16:40");
  await expect.poll(() => A.textContent()).toContain("0/1 done");
  // While both run, they say they overlap (slice 51).
  await expect.poll(() => B.getByTestId("overlap-label").count()).toBeGreaterThan(0);

  // 16:12: A has ended, so the plan rolls into B.
  await tick(page, 62);
  await top(page);
  await expect.poll(() => B.textContent()).toContain("Reactivate membership");
  expect(await B.textContent()).toContain("0/1 done");
  // A no longer shows it, counts it or scores it, and nothing claims an overlap with a window that is over.
  expect(await A.textContent()).not.toContain("Reactivate membership");
  expect(await A.textContent()).toContain("0/0 done");
  expect(await A.getByTestId("overlap-label").count()).toBe(0);
  expect(await B.getByTestId("overlap-label").count()).toBe(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/s53-${phone ? "phone" : "desktop"}-rolled.png`, fullPage: true });

  // A's sheet does not list it either.
  await A.getByRole("button", { name: /Edit window/ }).click();
  const sheet = page.getByRole("dialog");
  await sheet.waitFor();
  expect(await sheet.textContent()).not.toContain("Reactivate membership");
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "detached" });

  // Nothing is left in A to close out: no close-out nudge for it.
  expect(await page.getByRole("button", { name: /^Close out .*15:10/ }).count()).toBe(0);

  // The plan, once done in B, is counted once: 1/1 plans done today in the dashboard row for B.
  await (await mid(B.getByRole("checkbox", { name: "Reactivate membership done" }))).click();
  await expect.poll(() => B.textContent()).toContain("1/1 done");
  expect(await A.textContent()).toContain("0/0 done");
  await expect.poll(() => page.getByTestId("dash-done").textContent()).toMatch(/^(\d+)\/(\d+)$/);
  const [d, all] = (await page.getByTestId("dash-done").textContent())!.split("/").map(Number);
  expect(d).toBeLessThanOrEqual(all!);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/s53-${phone ? "phone" : "desktop"}-done.png`, fullPage: true });
  expect(errors).toEqual([]);
  await close();
}

describe("slice 53: a window shows only the plans it holds", () => {
  it("Scenario: A plan that moved to another window is no longer shown in the window it left (phone)", async () => { await plansMoveOn(true); });
  it("Scenario: A plan that moved to another window is no longer shown in the window it left (desktop)", async () => { await plansMoveOn(false); });
});
