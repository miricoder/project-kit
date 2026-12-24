import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

/**
 * Synthetic demo. `window.__vvH` lets a test make the visual viewport report a height other than
 * the layout one, which is what iOS does when it lays fixed bars out against a stale, shorter viewport.
 */
async function onDevice(phone: boolean) {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark", userAgent: IPHONE } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  await ctx.addInitScript(() => {
    const real = window.visualViewport;
    if (!real) return;
    const w = window as unknown as { __vvH: number | null };
    w.__vvH = null;
    const fake = new Proxy(real, {
      get(t, k) {
        if (k === "height" && w.__vvH != null) return w.__vvH;
        const v = Reflect.get(t, k, t);
        return typeof v === "function" ? v.bind(t) : v;
      },
    });
    Object.defineProperty(window, "visualViewport", { get: () => fake, configurable: true });
  });
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.clock.install({ time: new Date("2027-03-03T15:10:00") });
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });
  return { page, errors, close: () => ctx.close() };
}
const navEl = (page: Page, phone: boolean) => (phone ? page.locator("nav.bottomnav") : page.locator("aside.sidebar nav"));
const go = async (page: Page, phone: boolean, label: string) => { await navEl(page, phone).getByRole("link", { name: label }).click(); };
const rect = (page: Page, sel: string) => page.locator(sel).evaluate((e) => { const r = e.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; });
const scrollTo = async (page: Page, y: "top" | "middle" | "bottom") => {
  await page.evaluate((y) => {
    // On iPhone the content scrolls inside the frame (slice 103); elsewhere the page scrolls.
    const el = (document.documentElement.dataset.shell === "ios" ? document.querySelector(".app > .main") : document.scrollingElement) as HTMLElement;
    const max = el.scrollHeight - el.clientHeight;
    el.scrollTo(0, y === "top" ? 0 : y === "middle" ? Math.round(max / 2) : max);
  }, y);
  await page.waitForTimeout(150);
};
const toPlanWindows = async (page: Page, phone: boolean) => {
  await go(page, phone, "Plan");
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
  await page.getByTestId("view-windows").waitFor();
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
};

describe("Tab bar stays put (slice 100)", () => {
  for (const phone of [true, false]) {
    const dev = phone ? "phone" : "desktop";
    describe(dev, () => {
      it("Scenario: The tab bar stays on the bottom edge while scrolling up and down", async () => {
        const { page, errors, close } = await onDevice(phone);
        for (const tab of ["Plan", "Settings", "Compass"]) {
          if (tab === "Plan") await toPlanWindows(page, phone); else await go(page, phone, tab);
          expect(await page.evaluate(() => { const el = (document.documentElement.dataset.shell === "ios" ? document.querySelector(".app > .main") : document.scrollingElement) as HTMLElement; return el.scrollHeight > el.clientHeight + 200; })).toBe(true);
          for (const y of ["bottom", "middle", "top", "bottom"] as const) {
            await scrollTo(page, y);
            if (phone) {
              expect((await rect(page, "nav.bottomnav")).bottom).toBe(844);
              if (tab !== "Plan") expect((await rect(page, ".fab")).bottom).toBeLessThan((await rect(page, "nav.bottomnav")).top);
            } else {
              expect(Math.abs((await rect(page, "aside.sidebar")).top)).toBe(0);
            }
          }
        }
        await shot(page, `tabbar100-scrolled-${dev}`);
        if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
        expect(errors).toEqual([]);
        await close();
      }, 150_000);

      if (phone) it("Scenario: The tab bar goes back to the bottom edge when the phone lays it out too high", async () => {
        const { page, errors, close } = await onDevice(phone);
        await toPlanWindows(page, phone);
        await scrollTo(page, "middle");
        // What iOS did: fixed bars placed against a viewport 230 px shorter than the screen.
        await page.evaluate(() => { (window as unknown as { __vvH: number }).__vvH = 844; });
        await page.setViewportSize({ width: 390, height: 614 });
        await page.waitForFunction(() => Math.round(document.querySelector("nav.bottomnav")!.getBoundingClientRect().bottom) === 844);
        for (const y of ["bottom", "top", "middle"] as const) {
          await scrollTo(page, y);
          expect((await rect(page, "nav.bottomnav")).bottom).toBe(844);
        }
        // The simulated layout viewport ends at 614 px, so the runner cannot tap below it; click directly.
        await navEl(page, phone).getByRole("link", { name: "Settings" }).evaluate((e) => (e as HTMLElement).click());
        await page.getByTestId("storage-card").waitFor();
        await page.waitForFunction(() => Math.round(document.querySelector("nav.bottomnav")!.getBoundingClientRect().bottom) === 844);
        expect((await rect(page, ".fab")).bottom).toBeGreaterThan(614);
        await expect(page.locator("nav.bottomnav").getByRole("link", { name: "Settings" }).getAttribute("aria-current")).resolves.toBe("page");
        // When the screen is right again the bar does not move.
        await page.evaluate(() => { (window as unknown as { __vvH: number | null }).__vvH = null; });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForFunction(() => Math.round(document.querySelector("nav.bottomnav")!.getBoundingClientRect().bottom) === 844);
        await scrollTo(page, "bottom");
        expect((await rect(page, "nav.bottomnav")).bottom).toBe(844);
        expect(errors).toEqual([]);
        await close();
      }, 150_000);
    });
  }
});
