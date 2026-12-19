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

/** Slice 89: both measures fit the screen; side by side on a desktop, stacked on a phone. */
async function bothShown(m: Locator, phone: boolean) {
  const vw = m.page().viewportSize()!.width;
  const a = (await m.getByTestId("measure-velocity").boundingBox())!, b = (await m.getByTestId("measure-currency").boundingBox())!;
  if (phone) expect(b.y).toBeGreaterThanOrEqual(a.y + a.height - 1);
  else { expect(Math.abs(a.y - b.y)).toBeLessThan(2); expect(b.x).toBeGreaterThan(a.x + a.width - 1); }
  expect(Math.max(a.x + a.width, b.x + b.width)).toBeLessThanOrEqual(vw + 1);
}

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`Velocity and time as currency side by side (slice 79) · ${dev}`, () => {
    it("Scenario: Velocity and time as currency side by side", async () => {
      const { page, errors, close } = await onDevice(phone);
      const wp = await makeWindow(page);
      await wp.getByTestId("wp-tab-velocity").click();
      const m = wp.getByTestId("velocity-tab").getByTestId("measures");
      await expect(m.getByTestId("measure-velocity").innerText()).resolves.toMatch(/Velocity[\s\S]*This window/);
      await expect(m.getByTestId("measure-currency").innerText()).resolves.toMatch(/Time as currency/);
      // Slice 89: what each counts and the question it answers sit behind its ⓘ marker.
      await m.getByTestId("measure-velocity").getByTestId("tip-open").click();
      await expect(page.getByTestId("tip-pop").innerText()).resolves.toMatch(/each counts 1[\s\S]*on track for this trip or event/);
      await m.getByTestId("measure-velocity").getByTestId("tip-open").click();
      await m.getByTestId("measure-currency").getByTestId("tip-open").click();
      await expect(page.getByTestId("tip-pop").innerText()).resolves.toMatch(/planned minutes[\s\S]*using my time well/);
      await m.getByTestId("measure-currency").getByTestId("tip-open").click();
      await expect(m.getByTestId("measure-velocity-now").innerText()).resolves.toBe("Not started · 0 of 0 tasks");
      await expect(m.getByTestId("measure-currency-now").innerText()).resolves.toBe("No planned minutes in this window yet");
      await expect(m.locator(".measure.here").getAttribute("data-testid")).resolves.toBe("measure-velocity");
      await bothShown(m, phone);
      await shot(page, `p79-velocity-${dev}`);
      await page.keyboard.press("Escape");
      await wp.waitFor({ state: "detached" });
      await nav(page, phone, "Plan");
      await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Timeline" }).click();
      const t = page.getByTestId("tl-story").getByTestId("measures");
      await expect(t.locator(".measure.here").getAttribute("data-testid")).resolves.toBe("measure-currency");
      await expect(t.getByTestId("measure-currency").innerText()).resolves.toMatch(/All windows · Today/);
      await expect(t.getByTestId("measure-currency-now").innerText()).resolves.toBe(await page.getByTestId("story-budget").locator(".budget-big").innerText());
      await expect(t.getByTestId("measure-velocity-now").innerText()).resolves.toMatch(/^\d+ windows?: .*1 not started/);
      await bothShown(t, phone);
      await shot(page, `p79-timeline-${dev}`);
      expect(errors).toEqual([]);
      await close();
    }, 120_000);
  });
}
