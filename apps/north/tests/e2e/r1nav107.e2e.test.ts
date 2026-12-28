import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const title = (page: Page) => page.locator("header.topbar h1").innerText();
const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

/** Synthetic demo in the Release 1 layout. */
async function start(phone: boolean) {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(baseURL() + "/?layout=r1");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });
  return { page, errors, close: () => ctx.close() };
}
const unlockAgain = async (page: Page, url: string) => {
  await page.goto(url);
  await page.reload();   // a fresh open of NORTH at that address
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByRole("button", { name: /^unlock/i }).click();
};

for (const phone of [true, false]) describe(phone ? "phone" : "desktop", () => {
  it("Scenario: Release 1 opens on Today, also from the installed app's start address", async () => {
    const { page, errors, close } = await start(phone);
    await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
    await expect.poll(() => title(page)).toContain("Today");
    // The installed app starts at #/today (Money in Release 1): it still opens on Today.
    await unlockAgain(page, baseURL() + "/#/today");
    await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
    await expect.poll(() => title(page)).toContain("Today");
    // Money is one tap away, and stays where it is when tapped.
    if (phone) await page.getByTestId("bar-r1").getByRole("link", { name: "Money" }).click();
    else await page.getByTestId("nav-r1").getByRole("link", { name: "Money" }).click();
    await page.getByTestId("hero-story").waitFor();
    await expect.poll(() => title(page)).toContain("Money");
    expect(errors).toEqual([]);
    await close();
  });

  it("Scenario: The Archive shows Goals and Forecast read-only, with an export", async () => {
    const { page, errors, close } = await start(phone);
    await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
    await page.getByTestId("menu-btn").click();
    await page.getByTestId("menu-archive").click();
    await page.getByTestId("archive-banner").waitFor();
    await expect.poll(() => title(page)).toContain("Archive");
    expect(await page.getByTestId("archive-banner").innerText()).toContain("Read-only");
    // Goals are there to see, but nothing can be changed: every control in it is disabled.
    await page.getByTestId("view-goals").waitFor();
    expect(await page.getByTestId("archive-ro").evaluate((f) => (f as HTMLFieldSetElement).disabled)).toBe(true);
    expect(await page.getByTestId("archive-ro").getByRole("button", { name: "Add goal" }).isDisabled().catch(() => true)).toBe(true);
    const enabled = await page.getByTestId("archive-ro").locator("button:enabled, input:enabled, select:enabled, textarea:enabled").count();
    expect(enabled).toBe(0);
    // Export saves a file to this device.
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("archive-export").click()]);
    expect(dl.suggestedFilename()).toMatch(/^north-archive-\d{4}-\d{2}-\d{2}\.json$/);
    const body = JSON.parse(await (await import("node:fs/promises")).readFile((await dl.path())!, "utf8"));
    expect(body.kind).toBe("north-archive");
    expect(Array.isArray(body.goals)).toBe(true);
    await shot(page, `r1nav107-archive-${phone ? "phone" : "desktop"}`);
    expect(await noSideways(page)).toBe(true);
    // Forecast is the other half of the Archive.
    await page.getByTestId("archive-banner").getByRole("button", { name: "Forecast" }).click();
    await page.getByTestId("view-forecast").waitFor();
    await expect.poll(() => title(page)).toContain("Forecast · Archive");
    expect(errors).toEqual([]);
    await close();
  });

  it("Scenario: Goals are edited from Today's 1% strip and from Money", async () => {
    const { page, errors, close } = await start(phone);
    await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
    // Today: 1% today in the glance row (slice 125) opens the 1% strip, which opens the goals to add and edit.
    await page.getByTestId("glance-row").getByTestId("glance-one").click();
    const one = page.getByRole("dialog", { name: "1% today" });
    await one.getByTestId("goal-strip").waitFor();
    await shot(page, `r1nav107-strip-${phone ? "phone" : "desktop"}`);
    await page.getByTestId("goal-manage").click();
    const sheet = page.getByTestId("goals-sheet");
    await sheet.getByTestId("effort-goals").waitFor();
    expect(await sheet.locator("button:enabled").count()).toBeGreaterThan(0);
    await shot(page, `r1nav107-goals-sheet-${phone ? "phone" : "desktop"}`);
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "hidden" });
    await page.keyboard.press("Escape");
    await one.waitFor({ state: "hidden" });
    // Money: goals with a cost, editable.
    if (phone) await page.getByTestId("bar-r1").getByRole("link", { name: "Money" }).click();
    else await page.getByTestId("nav-r1").getByRole("link", { name: "Money" }).click();
    const mg = page.getByTestId("money-goals");
    await mg.locator("summary").click();
    await mg.getByTestId("view-goals").waitFor();
    expect(await mg.getByTestId("effort-goals").count()).toBe(0);   // effort goals live on Today
    const add = mg.getByRole("button", { name: /add goal/i }).first();
    expect(await add.isEnabled()).toBe(true);
    expect(await noSideways(page)).toBe(true);
    await shot(page, `r1nav107-money-goals-${phone ? "phone" : "desktop"}`);
    expect(errors).toEqual([]);
    await close();
  });
});
