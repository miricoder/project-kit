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

/** Plan → Windows → New window → 2027 · March → the 10th → 6 days, with a name, where and a budget (slice 67 flow, from Plan ahead). */
async function makeWindow(page: Page) {
  await top(page);
  await page.getByTestId("plan-ahead-open").click(); await page.getByTestId("ahead-calendar").click();
  const nw = page.getByTestId("new-window");
  await nw.getByTestId("nw-month").filter({ hasText: "March" }).click();
  await nw.getByTestId("nw-day").filter({ hasText: /^10$/ }).click();
  await nw.getByTestId("nw-next").click();
  await nw.getByTestId("nw-count").fill("6");
  await expect(nw.getByTestId("nw-sum").innerText()).resolves.toMatch(/Wed, Mar 10 → Mon, Mar 15\s*6 days/);
  await nw.getByTestId("nw-name").fill("Hyrox Glasgow");
  await nw.getByTestId("nw-where").fill("Glasgow, United Kingdom");
  await nw.getByTestId("nw-budget").check();
  await (await mid(nw.getByTestId("nw-create"))).click();
  const wp = page.getByTestId("window-page");
  await wp.waitFor();
  return wp;
}
const addOn = async (wp: Locator, dayIso: string, what: "task" | "cost", text: string, amount?: string, kind?: string) => {
  const d = dayIso ? wp.locator(`[data-day="${dayIso}"]`) : wp.getByTestId("window-whole");
  await (await mid(d.getByTestId(what === "task" ? "day-add-task" : "day-add-cost"))).click();
  await d.getByTestId(what === "task" ? "day-task-text" : "day-cost-text").fill(text);
  if (amount) await d.getByTestId("day-cost-amount").fill(amount);
  if (kind) await d.getByTestId("day-cost-kind").selectOption(kind);
  await d.getByTestId("day-add-save").click();
  return d;
};

const REPLY = "Here you go:\nCOST | flights | Return flight BER-GLA | 420 | 2027-03-10 | https://www.easyjet.com/en/\nCOST | stay | Hotel near SEC, 5 nights | 900 | all | https://www.booking.com/x\nCOST | rocket | Nope | 5 | all | x";

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`Ask Claude for prices (slice 72) · ${dev}`, () => {
    it("Scenario: Ask Claude with a brief that shares only the trip", async () => {
      const { page, errors, close } = await onDevice(phone);
      const wp = await makeWindow(page);
      await wp.getByTestId("wp-tab-budget").click();
      await wp.getByTestId("budget-claude").click();
      const ac = page.getByTestId("ask-claude");
      await ac.getByTestId("claude-from").fill("Berlin");
      const brief = await ac.getByTestId("claude-brief").innerText();
      expect(brief).toContain("Trip: Glasgow, United Kingdom · Mar 10, 2027 – Mar 15, 2027 (6 days, 5 nights)");
      expect(brief).toContain("From: Berlin");
      expect(brief).toContain("Need prices for: flights, stay, food & living, local travel");
      await page.evaluate(() => {
        const w = window as unknown as { copied: string[]; opened: string[] };
        w.copied = []; w.opened = [];
        Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t: string) => { w.copied.push(t); } } });
        window.open = ((u: string) => { w.opened.push(u); return null; }) as typeof window.open;
      });
      await ac.getByTestId("claude-copy").click();
      await expect(ac.getByTestId("claude-copied").innerText()).resolves.toMatch(/^Copied/);
      const sent = await page.evaluate(() => { const w = window as unknown as { copied: string[]; opened: string[] }; return { copied: w.copied, opened: w.opened }; });
      expect(sent.copied).toEqual([brief]);
      expect(sent.opened[0]).toMatch(/^https:\/\/claude\.ai\/new\?q=/);
      await shot(page, `p72-brief-${dev}`);
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Claude's reply lands as estimates until approved", async () => {
      const { page, errors, close } = await onDevice(phone);
      const wp = await makeWindow(page);
      await wp.getByTestId("wp-tab-budget").click();
      await wp.getByTestId("budget-claude").click();
      const ac = page.getByTestId("ask-claude");
      await ac.getByTestId("claude-reply").fill(REPLY);
      await ac.getByTestId("claude-read").click();
      await expect(ac.getByTestId("claude-line").count()).resolves.toBe(2);
      await expect(ac.getByTestId("claude-found").innerText()).resolves.toMatch(/Prices from Claude · \$1,320[\s\S]*easyjet\.com[\s\S]*unknown kind "rocket"/);
      await shot(page, `p72-reply-${dev}`);
      await ac.getByTestId("claude-use").click();
      await expect.poll(() => page.getByTestId("ask-claude").count()).toBe(0);
      const bt = wp.getByTestId("budget-tab");
      await expect(bt.innerText()).resolves.toContain("2 estimates in yellow until you approve.");
      await expect(bt.locator('[data-kind="flights"] td.est').innerText()).resolves.toBe("$420");
      await expect(bt.innerText()).resolves.toContain("Return flight BER-GLA · Flights · estimate · Claude · easyjet.com");
      await bt.getByTestId("budget-approve").click();
      await expect(bt.locator("td.est").count()).resolves.toBe(0);
      await expect(bt.getByTestId("budget-approved").innerText()).resolves.toContain("$1,320 left to pay is in your Forecast");
      expect(errors).toEqual([]);
      await close();
    });
  });
}
