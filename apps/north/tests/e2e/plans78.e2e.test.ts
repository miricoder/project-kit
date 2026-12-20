import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

/**
 * A stand-in for the on-phone model (the real one is a 1 GB download that needs a phone GPU). It answers the
 * way a small model might: chatty text around the JSON, and one suggestion that names a window that does not exist.
 */
const FAKE = `globalThis.__northTestEngine = {
  calls: 0,
  async generate(m) {
    this.calls++;
    const u = m[1].content;
    if (u.includes("Put each cost")) {
      const id = (u.match(/- id (\\S+):/) || [])[1];
      const rows = [...u.matchAll(/^(\\d+)\\. \\S+ · ([^·]+) ·/gm)].map((x) => ({ i: +x[1], window: /hotel|amzn/i.test(x[2]) ? id : "made-up", kind: /hotel/i.test(x[2]) ? "stay" : "other" }));
      return "Here you go: " + JSON.stringify({ rows });
    }
    return JSON.stringify({ costs: [{ kind: "flights", what: "Return flight BER-GLA", amount: 420, day: "2027-03-10", source: "https://www.easyjet.com/en/" }, { kind: "stay", what: "Hotel near SEC", amount: 900, day: "all", source: "https://www.booking.com/x" }] });
  },
  async unload() {}
};`;

const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };

/** Phone- or desktop-sized demo workspace on Plan → Windows at Wednesday 3 March 2027, 15:10. */
async function onDevice(phone: boolean) {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.clock.install({ time: new Date("2027-03-03T15:10:00") });
  await page.addInitScript(FAKE);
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

const nav = async (page: Page, phone: boolean, name: string) => (phone ? page.locator(".bottomnav").getByRole("link", { name }) : page.getByRole("link", { name, exact: true }).first()).click();
const tip = (scope: Page | Locator, id: string) => scope.locator(`[data-testid="tip"][data-tip="${id}"]`);
/**
 * Slice 82: a hint is only a marker until tapped. Closed it shows no hint text and takes one line at most;
 * tapped, its bubble opens inside the screen with the text; tapping elsewhere closes it.
 */
async function hintSays(page: Page, t: Locator, text: RegExp, label?: string) {
  const vw = page.viewportSize()!.width;
  await expect(t.getByTestId("tip-pop").count()).resolves.toBe(0);
  const marker = (await t.getByTestId("tip-open").boundingBox())!;
  expect(marker.height).toBeLessThanOrEqual(46);
  expect(marker.height).toBeGreaterThanOrEqual(44);                 // still easy to tap
  if (label) expect((await t.innerText()).replace(/\s+/g, " ")).toBe(`i ${label}`);
  else expect(marker.width).toBeLessThanOrEqual(46);                  // icon only
  await t.getByTestId("tip-open").click();
  const pop = t.getByTestId("tip-pop");
  await expect(pop.innerText()).resolves.toMatch(text);
  const box = (await pop.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(vw + 1);
  expect(box.width).toBeGreaterThan(Math.min(260, vw - 40));
  await expect(t.getByTestId("tip-open").getAttribute("aria-expanded")).resolves.toBe("true");
}

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`In-app hints (slices 78, 82) · ${dev}`, () => {
    it("Scenario: Tips say which AI help to use", async () => {
      const { page, errors, close } = await onDevice(phone);
      const wp = await makeWindow(page);
      await wp.getByTestId("wp-tab-budget").click();
      await hintSays(page, tip(wp, "ai-which"), /Ask Claude finds prices online[\s\S]*on-phone assistant sorts costs you upload[\s\S]*no AI/, "Which help to use?");
      await shot(page, `p82-budget-${dev}`);
      await wp.getByTestId("wp-tab-budget").click();                     // tapping elsewhere closes the hint, not the window
      await expect(tip(wp, "ai-which").getByTestId("tip-pop").count()).resolves.toBe(0);
      await wp.getByTestId("budget-upload").click();
      await hintSays(page, tip(page, "ai-upload"), /only sorts the rows NORTH could not place[\s\S]*find prices, use Ask Claude/, "Who sorts these?");
      await page.keyboard.press("Escape");                                // Escape closes the hint first…
      await expect(page.getByTestId("upload-costs").isVisible()).resolves.toBe(true);
      await page.keyboard.press("Escape");                                // …then the sheet
      await wp.getByTestId("budget-claude").click();
      await hintSays(page, tip(page, "ai-claude"), /Claude finds the prices[\s\S]*on-phone assistant can turn it into cost lines/, "Claude or the on-phone assistant?");
      await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
      await nav(page, phone, "Settings");
      await page.getByTestId("assistant-card").waitFor();
      await hintSays(page, tip(page, "ai-sees"), /only sees what you upload or paste[\s\S]*does not read Compass/);
      await page.keyboard.press("Escape");
      await nav(page, phone, "Compass");   // Ask NORTH moved to Compass with the money records (slice 93)
      await (await page.getByRole("region", { name: /^ask north$/i })).scrollIntoViewIfNeeded();
      await expect(page.getByRole("region", { name: /^ask north$/i }).isVisible()).resolves.toBe(true);
      await hintSays(page, tip(page, "ask-north"), /For prices use Ask Claude/);
      await shot(page, `p82-workspace-${dev}`);
      expect(errors).toEqual([]);
      await close();
    }, 120_000);

    it("Scenario: Hints open only when tapped", async () => {
      const { page, errors, close } = await onDevice(phone);
      await nav(page, phone, "Compass");
      const ms = page.getByTestId("money-story");
      await ms.waitFor();
      // No hint text on the page until a marker is tapped.
      await expect(page.getByTestId("tip-pop").count()).resolves.toBe(0);
      await expect(ms.innerText()).resolves.not.toMatch(/Counts your recurring items/);
      await hintSays(page, tip(ms, "money-tiers"), /Most: a sixth or more/);
      await hintSays(page, tip(ms, "money-counts"), /Counts your recurring items, trips, goals, approved window budgets and plan costs/);
      await expect(page.getByTestId("tip-pop").count()).resolves.toBe(1);  // opening one closes the other
      await shot(page, `p82-compass-${dev}`);
      await tip(ms, "money-counts").getByTestId("tip-open").click();       // tap the marker again to close
      await expect(page.getByTestId("tip-pop").count()).resolves.toBe(0);
      expect(errors).toEqual([]);
      await close();
    }, 120_000);
  });
}
