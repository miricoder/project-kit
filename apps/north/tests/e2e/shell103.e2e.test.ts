import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";

/** Synthetic demo at Wednesday 3 March 2027 on an iPhone, an Android phone or a computer. */
async function onDevice(dev: "iphone" | "android" | "desktop") {
  const ctx = await (await launch()).newContext(dev === "desktop" ? { viewport: { width: 1280, height: 800 }, colorScheme: "dark" }
    : { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark", userAgent: dev === "iphone" ? IPHONE : ANDROID });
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
  return { page, errors, close: () => ctx.close() };
}
const rect = (page: Page, sel: string) => page.locator(sel).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; });
/** How far the document itself scrolls and has scrolled, and how far the content frame has. */
const scrolls = (page: Page) => page.evaluate(() => {
  const d = document.scrollingElement!, m = document.querySelector<HTMLElement>(".app > .main")!;
  return { docRoom: d.scrollHeight - innerHeight, docTop: Math.round(d.scrollTop + scrollY), mainTop: Math.round(m.scrollTop), navPos: getComputedStyle(document.querySelector("nav.bottomnav")!).position };
});
const toPlanWindows = async (page: Page, nav: string) => {
  await page.locator(nav).getByRole("link", { name: "Plan" }).click();
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
  await page.getByTestId("view-windows").waitFor();
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
};

describe("iPhone frame: the page never scrolls under the tab bar (slice 103)", () => {
  it("Scenario: On iPhone the content scrolls inside the screen and the tab bar is not a floating layer", async () => {
    const { page, errors, close } = await onDevice("iphone");
    for (const tab of ["Plan", "Settings", "Compass"]) {
      if (tab === "Plan") await toPlanWindows(page, "nav.bottomnav"); else await page.locator("nav.bottomnav").getByRole("link", { name: tab }).click();
      // Opening a tab starts at its top.
      await expect(scrolls(page).then((s) => s.mainTop)).resolves.toBe(0);
      // A finger swipe up the content, three times.
      for (let k = 0; k < 3; k++) {
        await page.mouse.move(195, 500);
        await page.mouse.wheel(0, 900);
        await page.waitForTimeout(150);
        const s = await scrolls(page);
        expect(s.docRoom).toBeLessThanOrEqual(0);       // the document has nothing to scroll …
        expect(s.docTop).toBe(0);                        // … and has not moved
        expect(s.navPos).not.toBe("fixed");              // the bar sits in the frame, not on top of the page
        expect((await rect(page, "nav.bottomnav")).bottom).toBe(844);
        expect((await rect(page, ".app > .main")).bottom).toBe((await rect(page, "nav.bottomnav")).top);
      }
      await expect(scrolls(page).then((s) => s.mainTop)).resolves.toBeGreaterThan(500);
      await page.mouse.wheel(0, -5000);
      await page.waitForTimeout(150);
      expect((await rect(page, "nav.bottomnav")).bottom).toBe(844);
      if (tab !== "Plan") expect((await rect(page, ".fab")).bottom).toBeLessThan((await rect(page, "nav.bottomnav")).top);
      await shot(page, `shell103-${tab.toLowerCase()}-iphone`);
    }
    // The last thing on a page is reachable above the tab bar.
    await page.locator(".app > .main").evaluate((m) => m.scrollTo(0, m.scrollHeight));
    await page.waitForTimeout(150);
    const last = await page.locator("#main").evaluate((e) => Math.round(e.getBoundingClientRect().bottom));
    expect(last).toBeLessThanOrEqual((await rect(page, "nav.bottomnav")).top);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(errors).toEqual([]);
    await close();
  }, 150_000);

  it("Scenario: Android phones and computers keep normal page scrolling", async () => {
    for (const dev of ["android", "desktop"] as const) {
      const { page, errors, close } = await onDevice(dev);
      await toPlanWindows(page, dev === "desktop" ? "aside.sidebar nav" : "nav.bottomnav");
      expect(await page.evaluate(() => document.documentElement.dataset.shell ?? "")).toBe("");
      const s = await scrolls(page);
      expect(s.docRoom).toBeGreaterThan(200);
      if (dev === "android") expect(s.navPos).toBe("fixed");
      expect(errors).toEqual([]);
      await close();
    }
  }, 150_000);
});
