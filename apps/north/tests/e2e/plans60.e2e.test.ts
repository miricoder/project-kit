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
const addPlan = async (page: Page, text: string) => {
  const f = page.getByRole("form", { name: "Add a plan" });
  await (await mid(f.getByLabel("New plan"))).fill(text);
  await f.getByRole("button", { name: "Add", exact: true }).click();
};
const go = async (page: Page, r: string) => { await page.evaluate((h) => { location.hash = h; }, `#/${r}`); };
/** Leave NORTH for a while, then open it again on Plan → Windows. */
const away = async (page: Page, min: number) => {
  await go(page, "today");
  await page.clock.runFor(min * 60_000);
  await go(page, "plan");
  await page.getByTestId("view-windows").waitFor();
  await page.waitForTimeout(300);
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
};

async function outsideSaysWhich(phone: boolean) {
  const { page, errors, close } = await onDevice(phone);
  await top(page);
  await page.getByTestId("start-window").click();
  const st = page.getByTestId("start-sheet");
  await st.getByRole("button", { name: "1 h", exact: true }).click();
  await st.getByTestId("start-go").click();                    // Wed 3 Mar 15:10–16:10
  await top(page);
  const row = page.getByTestId("window-row").filter({ hasText: "15:10–16:10" });
  const load = () => row.getByTestId("win-load").innerText();
  await addPlan(page, "Call the bank");
  await addPlan(page, "Write the report 15:50-16:20");          // really runs 10 min past the window
  await expect.poll(load).toBe("1 h of 1 h planned · Write the report runs outside the window");
  const report = row.locator("[data-plan-id]").filter({ hasText: "Write the report" });
  expect(await report.getByTestId("plan-outside").innerText()).toBe("⚠ 15:50–16:20 is outside 15:10–16:10: tap to change");
  expect(await row.getByTestId("plan-outside").count()).toBe(1);

  // A plan planned for this evening sits in the tray; placed in this window, its old times go, its length stays.
  await addPlan(page, "Email the printer 19:00-19:20");
  const tray = page.getByTestId("tray-item").filter({ hasText: "Email the printer" });
  await (await mid(tray)).click();
  await page.getByTestId("place-sheet").getByTestId("place-window").filter({ hasText: "15:10–16:10" }).click();
  const printer = row.locator("[data-plan-id]").filter({ hasText: "Email the printer" });
  await printer.waitFor();
  expect(await printer.innerText()).not.toMatch(/19:00/);
  await expect.poll(load).toBe("1 h 20 min of 1 h planned · over · Write the report runs outside the window");
  expect(await row.getByTestId("plan-outside").count()).toBe(1);   // still only the report, named on its row
  if (process.env.NORTH_SHOTS) { await (await mid(report)).isVisible(); await page.screenshot({ path: `${process.env.NORTH_SHOTS}/s60-${phone ? "phone" : "desktop"}-warn.png` }); }

  // Fix the report's finish: the warning goes.
  await report.locator(".win-plan-main").click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Finish", { exact: false }).first().fill("16:00");
  await dlg.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(() => row.getByTestId("plan-outside").count()).toBe(0);
  await expect.poll(load).toBe("1 h of 1 h planned");
  if (process.env.NORTH_SHOTS) await page.screenshot({ path: `${process.env.NORTH_SHOTS}/s60-${phone ? "phone" : "desktop"}.png` });
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(phone ? 390 : 1280);
  await close();
}

describe("slice 60: outside the window is true and says which", () => {
  it("Scenario: Only plans really outside the window are warned about, and each is named (phone)", async () => { await outsideSaysWhich(true); });
  it("Scenario: Only plans really outside the window are warned about, and each is named (desktop)", async () => { await outsideSaysWhich(false); });
});
