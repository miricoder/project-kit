import { afterAll, describe, expect, it } from "vitest";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";

/**
 * Owner bug 2026-12-25: back in the installed app, the tab bar sat mid-screen. iOS had handed the page a stale,
 * shorter viewport (here 500 px) on an 844 px screen. The tab bar must still sit on the screen's bottom edge.
 */
describe("phone", () => {
  it("Scenario: Back in the installed iPhone app, the tab bar is on the bottom edge", async () => {
    const ctx = await (await launch()).newContext({ viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 }, userAgent: IPHONE, hasTouch: true, isMobile: true, colorScheme: "dark" });
    ctx.setDefaultTimeout(20_000);
    await ctx.addInitScript(() => Object.defineProperty(navigator, "standalone", { get: () => true }));
    const page = await ctx.newPage();
    const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(baseURL() + "/?layout=r1");
    await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
    await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
    await page.getByRole("button", { name: "Start an empty workspace" }).click();
    await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
    // iOS hands the page a stale, shorter viewport after a trip to the background.
    // The screen stays 844 px tall; only the page's viewport shrinks.
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 500, deviceScaleFactor: 3, mobile: true, screenWidth: 390, screenHeight: 844 });
    await page.evaluate(() => { dispatchEvent(new Event("resize")); });
    const bar = page.getByTestId("bar-r1");
    await expect.poll(async () => Math.round((await bar.boundingBox())!.y + (await bar.boundingBox())!.height)).toBe(844);
    // Leaving and coming back keeps it there.
    await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); dispatchEvent(new Event("pageshow")); });
    await page.waitForTimeout(1500);
    const b = (await bar.boundingBox())!;
    expect(Math.round(b.y + b.height)).toBe(844);
    if (SHOTS) {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844 });
      await page.screenshot({ path: `${SHOTS}/fullscreen111.png` });
    }
    expect(errors).toEqual([]);
    await ctx.close();
  });
});

describe("desktop", () => {
  it("Scenario: On a computer the layout keeps following the window", async () => {
    const ctx = await (await launch()).newContext({ viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
    ctx.setDefaultTimeout(20_000);
    const page = await ctx.newPage();
    await page.goto(baseURL() + "/?layout=r1");
    await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
    await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
    await page.getByRole("button", { name: "Start an empty workspace" }).click();
    await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
    await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); dispatchEvent(new Event("pageshow")); });
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => document.documentElement.style.getPropertyValue("--app-h"))).toBe("");
    expect(await page.getByTestId("nav-r1").isVisible()).toBe(true);
    await ctx.close();
  });
});
