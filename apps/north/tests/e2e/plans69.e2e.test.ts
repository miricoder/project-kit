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
const go = async (page: Page, dir: "Next day" | "Previous day", n: number) => { await top(page); for (let k = 0; k < n; k++) await page.getByRole("button", { name: dir }).click(); };
const tray = (page: Page) => page.getByTestId("tray-item").filter({ hasText: "Drop mom off" });

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`A plan with no window (slice 69) · ${dev}`, () => {
    it("Scenario: A plan with no window can be moved, edited or deleted", async () => {
      const { page, errors, close } = await onDevice(phone);
      await top(page);
      await page.getByTestId("plan-ahead-open").click();
      await page.getByTestId("ahead-input").fill("Drop mom off");
      await page.getByTestId("ahead-input").press("Enter");
      await page.keyboard.press("Escape");
      // A day ahead lists only its own plans: Thu 4 has it, Fri 5 does not.
      await go(page, "Next day", 2);
      await expect.poll(() => page.getByTestId("windows-date").innerText()).toMatch(/Fri Mar 5/);
      await expect(tray(page).count()).resolves.toBe(0);
      await go(page, "Previous day", 1);
      await (await mid(tray(page))).click();
      const ps = page.getByTestId("place-sheet");
      await expect(ps.getByTestId("place-move").isVisible()).resolves.toBe(true);
      await expect(ps.getByTestId("place-edit").isVisible()).resolves.toBe(true);
      await shot(page, `p69-place-${dev}`);
      await ps.getByTestId("place-move").click();
      const mv = page.getByTestId("move-sheet");
      await mv.locator('input[type="date"]').fill("2027-03-08");
      await mv.getByTestId("move-go").click();
      await expect.poll(() => tray(page).count()).toBe(0);
      await go(page, "Next day", 4);
      await expect.poll(() => page.getByTestId("windows-date").innerText()).toMatch(/Mon Mar 8/);
      await expect(tray(page).innerText()).resolves.not.toContain("from");
      await (await mid(tray(page))).click();
      await page.getByTestId("place-delete").click();
      await page.getByTestId("place-delete-yes").click();
      await expect.poll(() => tray(page).count()).toBe(0);
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors).toEqual([]);
      await close();
    });
  });
}
