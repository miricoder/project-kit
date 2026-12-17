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
/** A tip reads well on a phone: inside the screen, text not squeezed, "Got it" big enough to tap. */
async function readable(t: Locator) {
  const box = (await t.boundingBox())!, vw = t.page().viewportSize()!.width;
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(vw + 1);
  const body = (await t.locator(".tip-body").boundingBox())!;
  expect(body.width).toBeGreaterThan(box.width * 0.55);
  expect((await t.getByTestId("tip-hide").boundingBox())!.height).toBeGreaterThanOrEqual(44);
}

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`In-app tips (slice 78) · ${dev}`, () => {
    it("Scenario: Tips say which AI help to use", async () => {
      const { page, errors, close } = await onDevice(phone);
      const wp = await makeWindow(page);
      await wp.getByTestId("wp-tab-budget").click();
      const which = tip(wp, "ai-which");
      await expect(which.innerText()).resolves.toMatch(/Ask Claude finds prices online[\s\S]*on-phone assistant sorts costs you upload[\s\S]*no AI/);
      await readable(which);
      await shot(page, `p78-budget-${dev}`);
      await wp.getByTestId("budget-upload").click();
      await expect(tip(page, "ai-upload").innerText()).resolves.toMatch(/only sorts the rows NORTH could not place[\s\S]*find prices, use Ask Claude/);
      await page.keyboard.press("Escape");
      await wp.getByTestId("budget-claude").click();
      await expect(tip(page, "ai-claude").innerText()).resolves.toMatch(/Claude finds the prices[\s\S]*on-phone assistant can turn it into cost lines/);
      await page.keyboard.press("Escape");
      await nav(page, phone, "Workspace");
      await expect(tip(page, "ai-sees").innerText()).resolves.toMatch(/only sees what you upload or paste[\s\S]*does not read Compass/);
      await expect(page.getByRole("heading", { name: "Ask NORTH" }).isVisible()).resolves.toBe(true);
      await expect(tip(page, "ask-north").innerText()).resolves.toMatch(/For prices use Ask Claude/);
      expect(errors).toEqual([]);
      await close();
    }, 120_000);

    it("Scenario: Tips explain velocity and time as currency", async () => {
      const { page, errors, close } = await onDevice(phone);
      const wp = await makeWindow(page);
      await wp.getByTestId("wp-tab-velocity").click();
      const v = tip(wp.getByTestId("velocity-tab"), "velocity");
      await expect(v.innerText()).resolves.toMatch(/Velocity is this window only[\s\S]*each counts 1[\s\S]*Time as currency[\s\S]*minutes/);
      await readable(v);
      await shot(page, `p78-velocity-${dev}`);
      await page.keyboard.press("Escape");
      await wp.waitFor({ state: "detached" });
      await nav(page, phone, "Plan");
      await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Timeline" }).click();
      const t = tip(page.getByTestId("story-budget"), "time-currency");
      await expect(t.innerText()).resolves.toMatch(/counts planned minutes[\s\S]*Velocity tab counts tasks and money/);
      await readable(t);
      expect(errors).toEqual([]);
      await close();
    }, 120_000);

    it("Scenario: Hide a tip and bring it back", async () => {
      const { page, errors, close } = await onDevice(phone);
      await nav(page, phone, "Workspace");
      const t = tip(page, "ai-sees");
      await t.getByTestId("tip-hide").click();
      await expect(t.count()).resolves.toBe(0);
      await expect(tip(page, "ask-north").count()).resolves.toBe(1);
      await page.reload();
      await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
      await page.getByRole("button", { name: /^unlock/i }).click();
      await nav(page, phone, "Workspace");
      await page.getByTestId("assistant-card").waitFor();
      await expect(tip(page, "ai-sees").count()).resolves.toBe(0);
      await expect(page.getByTestId("tips-reset-msg").innerText()).resolves.toBe("1 tip hidden.");
      await page.getByTestId("tips-reset").click();
      await expect(page.getByTestId("tips-reset-msg").innerText()).resolves.toBe("Tips are back on every page.");
      await nav(page, phone, "Compass"); await nav(page, phone, "Workspace");
      await expect(tip(page, "ai-sees").count()).resolves.toBe(1);
      expect(errors).toEqual([]);
      await close();
    }, 120_000);
  });
}
