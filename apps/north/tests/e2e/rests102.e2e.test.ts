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

describe("Slice 101: hints on the time bank and day slack", () => {
  for (const phone of [true, false]) describe(phone ? "phone" : "desktop", () => {
    it("Scenario: Tap the hint to learn what the time bank and day slack are for", async () => {
      const { page, errors, close } = await onDevice(phone);
      await top(page);
      const w = page.getByTestId("wallet");
      await w.locator('[data-tip="wallet-bank"]').getByTestId("tip-open").click();
      await expect(page.getByTestId("tip-pop").innerText()).resolves.toMatch(/time you have already earned and can spend on yourself/);
      await shot(page, `rests101-bank-${phone ? "phone" : "desktop"}`);
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("tip-pop").count()).resolves.toBe(0);
      await w.locator('[data-tip="wallet-slack"]').getByTestId("tip-open").click();
      await expect(page.getByTestId("tip-pop").innerText()).resolves.toMatch(/spare room left in today's windows[\s\S]*never saved or spent/);
      const pop = await page.getByTestId("tip-pop").boundingBox();
      expect(pop!.x).toBeGreaterThanOrEqual(0);
      expect(pop!.x + pop!.width).toBeLessThanOrEqual(phone ? 390 : 1280);
      await shot(page, `rests101-slack-${phone ? "phone" : "desktop"}`);
      expect(errors).toEqual([]);
      await close();
    });
  });
});

describe("Slice 102: manage rests from the time bank", () => {
  for (const phone of [true, false]) describe(phone ? "phone" : "desktop", () => {
    it("Scenario: Change, postpone, swap and remove a rest from the time bank", async () => {
      const { page, errors, close } = await onDevice(phone);
      const w = await earn(page);
      await spend(page, w, "Read", "10", "18:00");
      await spend(page, w, "Walk outside", "10", "19:00");
      const bank0 = mins(await w.getByTestId("wallet-bank").innerText());
      // Change it: another activity, 15 minutes.
      await (await mid(rowAt(page, "18:00–18:10").getByTestId("rest-manage"))).click();
      let rs = page.getByTestId("rest-sheet");
      await expect(rs.getByTestId("rest-kind").innerText()).resolves.toMatch(/From your time bank · 18:00–18:10 · 10 min/);
      await rs.getByRole("button", { name: "Call a friend" }).click();
      await rs.getByTestId("rest-minutes").fill("15");
      await shot(page, `rests102-sheet-${phone ? "phone" : "desktop"}`);
      await rs.getByTestId("rest-save").click();
      const r1 = rowAt(page, "18:00–18:15");
      await expect(r1.locator(".window-title").innerText()).resolves.toBe("Call a friend");
      await expect(r1.getByTestId("reward-label").innerText()).resolves.toBe("From your time bank · 15 min");
      await top(page);
      expect(mins(await w.getByTestId("wallet-bank").innerText())).toBe(bank0 - 5);
      // Postpone it 30 minutes (tapping the block itself opens the same sheet).
      await (await mid(r1.locator(".window-head"))).click();
      rs = page.getByTestId("rest-sheet");
      await rs.getByTestId("rest-postpone").getByRole("button", { name: "+30 min" }).click();
      await rowAt(page, "18:30–18:45").waitFor();
      // Swap times with the walk.
      await (await mid(rowAt(page, "18:30–18:45").getByTestId("rest-manage"))).click();
      rs = page.getByTestId("rest-sheet");
      await rs.getByTestId("rest-swap-with").selectOption({ label: "Walk outside · 19:00–19:10" });
      await rs.getByTestId("rest-swap").click();
      await expect(rowAt(page, "19:00–19:15").locator(".window-title").innerText()).resolves.toBe("Call a friend");
      await expect(rowAt(page, "18:30–18:40").locator(".window-title").innerText()).resolves.toBe("Walk outside");
      // Remove the walk: its 10 minutes go back into the bank.
      await (await mid(rowAt(page, "18:30–18:40").getByTestId("rest-manage"))).click();
      rs = page.getByTestId("rest-sheet");
      await rs.getByTestId("rest-remove").click();
      await rs.getByTestId("rest-remove-yes").click();
      await expect(page.getByTestId("window-row").filter({ hasText: "Walk outside" }).count()).resolves.toBe(0);
      await top(page);
      expect(mins(await w.getByTestId("wallet-bank").innerText())).toBe(bank0 + 5);
      await shot(page, `rests102-after-${phone ? "phone" : "desktop"}`);
      expect(errors).toEqual([]);
      await close();
    });
  });
});
