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

async function staysInWindow(phone: boolean) {
  const { page, errors, close } = await onDevice(phone);
  await top(page);
  await page.getByTestId("start-window").click();
  const st = page.getByTestId("start-sheet");
  await st.getByRole("button", { name: "1 h", exact: true }).click();
  await st.getByTestId("start-go").click();                    // Wed 3 Mar 15:10–16:10
  await top(page);
  await addPlan(page, "Write the report 15:10-15:30");
  await addPlan(page, "Call the bank");
  const row = page.getByTestId("window-row").filter({ hasText: "15:10–16:10" });
  const plans = () => row.locator("[data-plan-id]").allInnerTexts().then((t) => t.join(" | "));
  const inTray = (t: string) => page.getByTestId("tray-item").filter({ hasText: t }).count();
  expect(await plans()).toMatch(/Write the report[\s\S]*Call the bank|Call the bank[\s\S]*Write the report/);

  // 15:45: the report is 15 minutes past its finish, but the window runs to 16:10: both plans stay.
  await away(page, 35);
  expect(await plans()).toMatch(/Write the report/);
  expect(await plans()).toMatch(/Call the bank/);
  expect(await inTray("Write the report")).toBe(0);
  expect(await page.getByTestId("dash-rolled").innerText()).toBe("0");

  // 16:20: the window has ended. The plans wait in it for the close-out, not in "no window".
  await away(page, 35);
  await page.getByTestId("windows-ended").waitFor();
  expect(await page.getByTestId("ended-when").innerText()).toMatch(/Wed Mar 3 · 15:10–16:10/);
  await page.getByTestId("ended-show").click();
  expect(await plans()).toMatch(/Write the report/);
  expect(await plans()).toMatch(/Call the bank/);
  expect(await inTray("Write the report")).toBe(0);
  expect(await inTray("Call the bank")).toBe(0);
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(phone ? 390 : 1280);
  await close();
}

describe("slice 59: a plan stays in its window", () => {
  it("Scenario: A plan stays in its window until the window ends, and never drops to no window (phone)", async () => { await staysInWindow(true); });
  it("Scenario: A plan stays in its window until the window ends, and never drops to no window (desktop)", async () => { await staysInWindow(false); });
});
