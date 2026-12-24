import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };
const top = (page: Page) => page.evaluate(() => window.scrollTo(0, 0));
/** "1 h 5 min" → 65. */
const mins = (t: string) => { const h = /(\d+)\s*h/.exec(t), m = /(\d+)\s*min/.exec(t); return (h ? +h[1]! * 60 : 0) + (m ? +m[1]! : 0); };

/** Synthetic demo on Plan → Windows at Wednesday 3 March 2027, 15:10 (phone 390×844 or desktop 1280×800). */
async function onDevice(phone: boolean) {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark", userAgent: IPHONE } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.clock.install({ time: new Date("2027-03-03T15:10:00") });
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });
  await (phone ? page.locator("nav.bottomnav") : page.locator("aside.sidebar nav")).getByRole("link", { name: "Plan" }).click();
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
  await page.getByTestId("view-windows").waitFor();
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
  return { page, errors, close: () => ctx.close() };
}
/** Start an hour now, add a 20-minute plan, say yes to the offer into the bank, and finish it: time in the bank. */
async function earn(page: Page) {
  await top(page);
  await page.getByTestId("start-window").click();
  const st = page.getByTestId("start-sheet");
  await st.getByRole("button", { name: "1 h", exact: true }).click();
  await st.getByTestId("start-go").click();
  const f = page.getByRole("form", { name: "Add a plan" });
  const add = f.getByRole("button", { name: "Add", exact: true });
  for (let k = 0; k < 4 && !(await add.isEnabled()); k++) { await (await mid(f.getByLabel("New plan"))).fill("Email the printer 20m"); await page.waitForTimeout(150); }
  await add.click();
  await top(page);
  const w = page.getByTestId("wallet");
  await w.getByTestId("offer-yes").click();
  await page.getByTestId("reward-sheet").getByTestId("reward-bank").check();
  await page.getByTestId("reward-sheet").getByTestId("reward-go").click();
  await (await mid(page.getByRole("checkbox", { name: "Email the printer done" }))).check();
  await top(page);
  await w.getByTestId("wallet-earned").waitFor();
  return w;
}
const spend = async (page: Page, w: Locator, what: string, m: string, at: string) => {
  await top(page);
  await w.getByTestId("spend-open").click();
  const sp = page.getByTestId("spend-sheet");
  await sp.getByTestId("spend-activity").fill(what);
  await sp.getByTestId("spend-minutes").fill(m);
  await sp.getByTestId("spend-at").fill(at);
  await sp.getByTestId("spend-go").click();
};
const rowAt = (page: Page, range: string) => page.getByTestId("window-row").filter({ hasText: range });

async function setLimit(page: Page, amount: string) {
  await top(page);
  await page.getByTestId("day-summary").getByTestId("budget-limit-open").click();
  const d = page.getByRole("dialog", { name: "Daily spending limit" });
  await d.getByTestId("budget-limit-amount").fill(amount);
  await d.getByTestId("budget-scope-from").check();
  await d.getByTestId("budget-limit-save").click();
  await d.waitFor({ state: "hidden" });
}

describe("Slice 105: costs on rests and time-bank windows", () => {
  for (const phone of [true, false]) describe(phone ? "phone" : "desktop", () => {
    it("Scenario: Add a cost to a time-bank rest and it counts against the daily limit", async () => {
      const { page, errors, close } = await onDevice(phone);
      const w = await earn(page);
      await spend(page, w, "Trader Joe's", "15", "18:00");
      await setLimit(page, "20");
      const sum = page.getByTestId("day-summary");
      await expect(sum.getByTestId("sum-spent").innerText()).resolves.toBe("$0.00");
      // The rest has its own +$ button next to Change · postpone · remove.
      const rest = rowAt(page, "18:00–18:15");
      const btn = rest.getByTestId("rest-cost");
      await expect(btn.innerText()).resolves.toBe("+$ Add a cost");
      await (await mid(btn)).click();
      const q = page.getByTestId("costs-quick");
      await expect(q.innerText()).resolves.toMatch(/count in this day's spending limit/);
      await q.getByTestId("cost-spent").click();
      await q.getByTestId("cost-what").fill("Groceries");
      await q.getByTestId("cost-amount").fill("27.27");
      await q.getByTestId("cost-save").click();
      await shot(page, `rests105-sheet-${phone ? "phone" : "desktop"}`);
      await page.keyboard.press("Escape");
      await expect.poll(() => btn.innerText()).toBe("💵 $27.27 spent");
      // It counts in the day's spending and goes over the $20 limit.
      await top(page);
      await expect(sum.getByTestId("sum-spent").innerText()).resolves.toBe("$27.27");
      await expect(sum.getByTestId("budget-alert").innerText()).resolves.toMatch(/Over the daily limit by \$7\.27/);
      await shot(page, `rests105-over-${phone ? "phone" : "desktop"}`);
      // Kept after a reload (stored on the rest, in the vault).
      await page.reload();
      await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
      await page.getByRole("button", { name: /^unlock/i }).click();
      await page.getByTestId("view-windows").waitFor();
      if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
      await expect.poll(() => rowAt(page, "18:00–18:15").getByTestId("rest-cost").innerText()).toBe("💵 $27.27 spent");
      await expect(page.getByTestId("day-summary").getByTestId("sum-spent").innerText()).resolves.toBe("$27.27");
      expect(errors).toEqual([]);
      await close();
    }, 120_000);
  });
});
