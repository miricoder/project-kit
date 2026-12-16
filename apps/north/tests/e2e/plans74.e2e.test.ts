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

const num = async (l: Locator) => Number(await l.innerText());

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`Schengen days in a window (slice 74) · ${dev}`, () => {
    it("Scenario: Schengen days for a window from where it is", async () => {
      const { page, errors, close } = await onDevice(phone);
      const wp = await makeWindow(page);
      await wp.getByTestId("wp-tab-schengen").click();
      const st = wp.getByTestId("schengen-tab");
      await expect(st.getByTestId("sch-zone").inputValue()).resolves.toBe("non-schengen");
      await expect(num(st.getByTestId("sch-uses"))).resolves.toBe(0);
      const free = await num(st.getByTestId("sch-free"));
      expect(free).toBeGreaterThan(0);
      await expect(num(st.getByTestId("sch-left"))).resolves.toBe(free);
      await shot(page, `p74-outside-${dev}`);
      // Say it is in Schengen: its 6 days count.
      await st.getByTestId("sch-zone").selectOption("schengen");
      await expect(num(st.getByTestId("sch-uses"))).resolves.toBe(6);
      await expect(num(st.getByTestId("sch-left"))).resolves.toBe(Math.max(0, free - 6));
      await expect(st.getByTestId("sch-stay").filter({ hasText: "Hyrox Glasgow" }).innerText()).resolves.toMatch(/Mar 10 – Mar 15\s*6 d/);
      await expect(st.innerText()).resolves.toContain("Planning aid, not legal advice.");
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: A window that would go over 90 days is flagged", async () => {
      const { page, errors, close } = await onDevice(phone);
      await top(page);
      await page.getByTestId("plan-ahead-open").click(); await page.getByTestId("ahead-calendar").click();
      const nw = page.getByTestId("new-window");
      await nw.getByTestId("nw-month").filter({ hasText: "March" }).click();
      await nw.getByTestId("nw-day").filter({ hasText: /^10$/ }).click();
      await nw.getByTestId("nw-next").click();
      await nw.getByTestId("nw-unit-months").click();
      await nw.getByTestId("nw-count").fill("4");
      await nw.getByTestId("nw-name").fill("Lisbon season");
      await nw.getByTestId("nw-where").fill("Lisbon, Portugal");
      await (await mid(nw.getByTestId("nw-create"))).click();
      const wp = page.getByTestId("window-page");
      await wp.getByTestId("wp-tab-schengen").click();
      const st = wp.getByTestId("schengen-tab");
      await expect(st.getByTestId("sch-zone").inputValue()).resolves.toBe("schengen");
      await expect(st.getByTestId("sch-over").innerText()).resolves.toMatch(/^Over 90 days on \w{3} \d{1,2}\. Shorten it or move it later\.$/);
      await expect(num(st.getByTestId("sch-left"))).resolves.toBe(0);
      await shot(page, `p74-over-${dev}`);
      expect(errors).toEqual([]);
      await close();
    });
  });
}
