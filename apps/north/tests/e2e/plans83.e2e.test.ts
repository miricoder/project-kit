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
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

const addPlan = async (page: Page, text: string) => {
  const f = page.getByRole("form", { name: "Add a plan" });
  await (await mid(f.getByLabel("New plan"))).fill(text);
  await f.getByRole("button", { name: "Add", exact: true }).click();
};
/** A window from 15:00 to 16:00 with one plan.*/
async function meetingWindow(page: Page, text = "Eat") {
  await page.getByTestId("start-window").click();
  const st = page.getByTestId("start-sheet");
  await st.getByTestId("start-time").fill("15:00");
  await st.getByRole("button", { name: "1 h", exact: true }).click();
  await st.getByTestId("start-go").click();
  await addPlan(page, text);
  await top(page);
  return page.getByTestId("window-row").filter({ has: page.locator(".win-plan-main", { hasText: text }) });
}
const row = (page: Page, text: string) => page.getByTestId("win-plan").filter({ has: page.locator(".win-plan-main", { hasText: text }) });
const nav = async (page: Page, phone: boolean, to: string) => { await (phone ? page.locator(".bottomnav").getByRole("link", { name: to }) : page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: to })).click(); };


for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`Cost lines add up (slice 83) · ${dev}`, () => {
    it("Scenario: Each cost line adds to the plan's total", async () => {
      // Owner bug 2026-12-18: a planned meal and a spent ride on one plan read "$4.06 spent of $25.00".
      const { page, errors, close } = await onDevice(phone);
      const win = await meetingWindow(page, "Brunch with friends");
      await (await mid(row(page, "Brunch with friends").getByTestId("row-cost"))).click();
      const q = page.getByTestId("costs-quick");
      await q.getByTestId("cost-planned").click();
      await expect(q.getByTestId("cost-save").innerText()).resolves.toBe("Add planned cost");
      await q.getByTestId("cost-what").fill("Brunch");
      await q.getByTestId("cost-amount").fill("18");
      await q.getByTestId("cost-save").click();
      await q.getByTestId("cost-spent").click();
      await expect(q.getByTestId("cost-save").innerText()).resolves.toBe("Add spent cost");
      await q.getByTestId("cost-what").fill("Bus there");
      await q.getByTestId("cost-amount").fill("3.50");
      await q.getByTestId("cost-kind").selectOption("transport");
      await q.getByTestId("cost-save").click();
      await expect(q.getByTestId("cost-row").allInnerTexts()).resolves.toEqual([expect.stringMatching(/Brunch\s*Food · Planned\s*\$18\.00/), expect.stringMatching(/Bus there\s*Transport · Spent\s*\$3\.50/)]);
      await expect(q.getByTestId("cost-sum").innerText()).resolves.toBe("$3.50 spent + $18.00 planned = $21.50");
      await shot(page, `p83-sum-${dev}`);
      await page.keyboard.press("Escape");
      await q.waitFor({ state: "detached" });
      await expect(row(page, "Brunch with friends").getByTestId("row-cost").innerText()).resolves.toBe("$21.50");
      await expect(win.getByTestId("win-costs").innerText()).resolves.toBe("💵 $3.50 spent + $18.00 planned = $21.50");
      await (await mid(win.getByTestId("win-costs"))).click();
      await expect(page.getByTestId("window-costs-sum").innerText()).resolves.toBe("$3.50 spent + $18.00 planned = $21.50");
      await page.keyboard.press("Escape");
      // Compass counts both lines, not only what is spent.
      await nav(page, phone, "Compass");
      await page.getByTestId("ms-spend").getByTestId("ms-class").filter({ hasText: "Day-to-day" }).click();
      const dd = page.getByTestId("spend-sheet").getByTestId("spend-class").filter({ hasText: "Day-to-day" });
      await expect(dd.getByTestId("spend-group").allInnerTexts()).resolves.toContainEqual(expect.stringMatching(/Plans · Brunch with friends\s*\$22/));
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Mark a planned cost spent with what it really cost", async () => {
      const { page, errors, close } = await onDevice(phone);
      await meetingWindow(page, "Brunch with friends");
      const chip = row(page, "Brunch with friends").getByTestId("row-cost");
      await (await mid(chip)).click();
      const q = page.getByTestId("costs-quick");
      await q.getByTestId("cost-planned").click();
      await q.getByTestId("cost-what").fill("Brunch");
      await q.getByTestId("cost-amount").fill("18");
      await q.getByTestId("cost-save").click();
      await q.getByTestId("cost-spent").click();
      await q.getByTestId("cost-what").fill("Bus there");
      await q.getByTestId("cost-amount").fill("3.50");
      await q.getByTestId("cost-save").click();
      // Spent ✓ asks what it really cost, starting from the planned amount.
      await q.getByTestId("cost-mark-spent").click();
      const ed = q.getByTestId("cost-editor");
      await expect(ed.innerText()).resolves.toContain("Planned $18.00 · what did it really cost?");
      await expect(ed.getByTestId("cost-edit-amount").inputValue()).resolves.toBe("18.00");
      await expect(ed.getByTestId("cost-edit-spent").getAttribute("aria-pressed")).resolves.toBe("true");
      await ed.getByTestId("cost-edit-amount").fill("16.40");
      await shot(page, `p83-edit-${dev}`);
      await ed.getByTestId("cost-edit-save").click();
      await expect(q.getByTestId("cost-row").first().innerText()).resolves.toMatch(/Brunch\s*Food · Spent\s*\$16\.40/);
      await expect(q.getByTestId("cost-sum").innerText()).resolves.toBe("$19.90 spent");
      // A line labelled wrong can be switched back: the bus is still to pay.
      await q.getByTestId("cost-edit").nth(1).click();
      await q.getByTestId("cost-editor").getByTestId("cost-edit-planned").click();
      await q.getByTestId("cost-editor").getByTestId("cost-edit-save").click();
      await expect(q.getByTestId("cost-row").nth(1).innerText()).resolves.toMatch(/Bus there\s*\w+ · Planned\s*\$3\.50/);
      await expect(q.getByTestId("cost-sum").innerText()).resolves.toBe("$16.40 spent + $3.50 planned = $19.90");
      // It is saved: close, open again.
      await page.keyboard.press("Escape");
      await q.waitFor({ state: "detached" });
      await expect(chip.innerText()).resolves.toBe("$19.90");
      await (await mid(chip)).click();
      await expect(q.getByTestId("cost-sum").innerText()).resolves.toBe("$16.40 spent + $3.50 planned = $19.90");
      await shot(page, `p83-after-${dev}`);
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors).toEqual([]);
      await close();
    });
  });
}
