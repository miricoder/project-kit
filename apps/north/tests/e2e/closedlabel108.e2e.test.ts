import { afterAll, describe, expect, it } from "vitest";
import type { Locator } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;
const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };

/** Synthetic demo on Plan → Windows, the clock fixed at Wednesday 3 March 2027, 18:20. */
async function start(phone: boolean) {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.clock.setFixedTime(new Date("2027-03-03T18:20:00"));
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });
  await page.locator(phone ? ".bottomnav" : "aside nav").getByRole("link", { name: "Plan" }).click();
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
  await page.getByTestId("view-windows").waitFor();
  return { page, errors, close: () => ctx.close() };
}

for (const phone of [true, false]) describe(phone ? "phone" : "desktop", () => {
  it("Scenario: Every closed window says Closed, with its score or no plans", async () => {
    const { page, errors, close } = await start(phone);
    // A window with no plans, closed.
    await page.getByTestId("start-window").click();
    await page.getByTestId("start-title").fill("Empty block");
    await page.getByTestId("start-go").click();
    await page.getByTestId("win-live").getByRole("button", { name: "Open Empty block" }).click();
    await (await mid(page.getByTestId("window-close-now"))).click();
    await (await mid(page.getByTestId("closeout").getByTestId("closeout-save"))).click();
    const closed = page.getByTestId("windows-closed");
    await closed.waitFor();
    await expect.poll(() => closed.getByTestId("window-score").first().innerText()).toBe("Closed · no plans");
    // A window with a plan done, closed: it says Closed too, with its score.
    await page.getByTestId("start-window").click();
    await page.getByTestId("start-title").fill("Work block");
    await page.getByTestId("start-go").click();
    await page.getByTestId("win-live").getByRole("button", { name: "Open Work block" }).click();
    const sheet = page.getByTestId("window-sheet");
    await sheet.getByLabel("New plan").fill("Write the report");
    await sheet.getByRole("button", { name: "Add plan" }).click();
    await (await mid(sheet.getByRole("checkbox", { name: "Write the report" }))).check();
    await (await mid(sheet.getByRole("button", { name: "Save", exact: true }))).click();
    await page.getByTestId("win-live").getByRole("button", { name: "Open Work block" }).click();
    await (await mid(page.getByTestId("window-close-now"))).click();
    await (await mid(page.getByTestId("closeout").getByTestId("closeout-save"))).click();
    await expect.poll(() => closed.getByTestId("window-score").count()).toBe(2);
    const labels = await closed.getByTestId("window-score").allInnerTexts();
    expect(labels).toContain("Closed · no plans");
    expect(labels.some((l) => /^Closed · \d+%$/.test(l))).toBe(true);
    // The average says how many windows it is taken over.
    expect(await closed.getByTestId("closed-toggle").innerText()).toMatch(/Closed · 2 windows · avg \d+% \(1 scored\)/);
    // The label does not sit on top of the window's name.
    for (const r of await closed.getByTestId("window-row").all()) {
      const t = (await r.locator(".window-title").boundingBox())!, s = (await r.getByTestId("window-score").boundingBox())!;
      const textEnd = await r.locator(".window-title").evaluate((e) => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect().right; });
      expect(textEnd <= s.x || t.y + t.height <= s.y || s.y + s.height <= t.y).toBe(true);
    }
    if (SHOTS) await closed.screenshot({ path: `${SHOTS}/closed108-${phone ? "phone" : "desktop"}.png` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    expect(errors).toEqual([]);
    await close();
  });
});
