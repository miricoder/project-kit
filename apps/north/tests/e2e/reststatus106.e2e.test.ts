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

const setStatus = async (page: Page, range: string, st: "done" | "short" | "over" | "skipped", minutes?: number) => {
  await (await mid(rowAt(page, range).getByTestId("rest-status"))).click();
  const sh = page.getByTestId("rest-status-sheet");
  await sh.getByTestId(`rest-st-${st}`).click();
  if (minutes !== undefined) await sh.getByTestId("rest-st-minutes").fill(String(minutes));
  return sh;
};

describe("Slice 106: status on rests and time-bank windows", () => {
  for (const phone of [true, false]) describe(phone ? "phone" : "desktop", () => {
    it("Scenario: Set how a rest went and the time bank, glance and Timeline follow", async () => {
      const { page, errors, close } = await onDevice(phone);
      const w = await earn(page);
      await spend(page, w, "Trader Joe's", "10", "18:00");
      await top(page);
      const bank0 = mins(await w.getByTestId("wallet-bank").innerText());
      const chip = rowAt(page, "18:00–18:10").getByTestId("rest-status");
      await expect(chip.innerText()).resolves.toBe("Status · upcoming");
      // Shorter: 4 of 10 minutes, so 6 go back to the bank.
      let sh = await setStatus(page, "18:00–18:10", "short", 4);
      await expect(sh.getByTestId("rest-st-effect").innerText()).resolves.toBe("6 min go back to your time bank.");
      await shot(page, `rests106-sheet-${phone ? "phone" : "desktop"}`);
      await sh.getByTestId("rest-st-save").click();
      await expect.poll(() => chip.innerText()).toBe("✓ Took 4 min of 10 min · 6 min back");
      await top(page);
      expect(mins(await w.getByTestId("wallet-bank").innerText())).toBe(bank0 + 6);
      await expect(page.getByTestId("day-summary").getByTestId("sum-rest").innerText()).resolves.toMatch(/Rest 4 min of 10 min taken · 6 min back to the bank/);
      // Longer, past what the bank holds: the extra beyond the bank is lost time.
      const over = 10 + bank0 + 5;
      sh = await setStatus(page, "18:00–18:10", "over", over);
      await expect(sh.getByTestId("rest-st-effect").innerText()).resolves.toMatch(new RegExp(`5 min of that is past what it holds and counts as lost time`));
      await sh.getByTestId("rest-st-save").click();
      await expect.poll(() => chip.innerText()).toMatch(/^⚠ Took .* over$/);
      await top(page);
      expect(mins(await w.getByTestId("wallet-bank").innerText())).toBe(0);
      await expect(page.getByTestId("day-summary").getByTestId("sum-rest").innerText()).resolves.toMatch(/5 min past the bank, counted as lost/);
      await shot(page, `rests106-over-${phone ? "phone" : "desktop"}`);
      // Timeline: the 5 minutes are in the day's lost time.
      await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Timeline" }).click();
      const story = page.getByTestId("tl-story").getByTestId("story-budget");
      await expect(story.innerText()).resolves.toMatch(/5 min lost[\s\S]*5 min of rest went past your time bank/);
      await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
      await page.getByTestId("view-windows").waitFor();
      // Skipped: all 10 minutes back.
      sh = await setStatus(page, "18:00–18:10", "skipped");
      await sh.getByTestId("rest-st-save").click();
      await expect.poll(() => chip.innerText()).toBe("Skipped · 10 min back to the bank");
      await top(page);
      expect(mins(await w.getByTestId("wallet-bank").innerText())).toBe(bank0 + 10);
      // Clear: taken as planned again, the bank as it was.
      await (await mid(chip)).click();
      await page.getByTestId("rest-status-sheet").getByTestId("rest-st-clear").click();
      await expect.poll(() => chip.innerText()).toBe("Status · upcoming");
      await top(page);
      expect(mins(await w.getByTestId("wallet-bank").innerText())).toBe(bank0);
      expect(errors).toEqual([]);
      await close();
    }, 150_000);
  });
});
