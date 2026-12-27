import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, yesStarted } from "./helpers.ts";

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
const startHour = async (page: Page) => {
  await top(page);
  await page.getByTestId("start-window").click();
  const st = page.getByTestId("start-sheet");
  await st.getByRole("button", { name: "1 h", exact: true }).click();
  await st.getByTestId("start-go").click();
  await top(page);
};
const addPlan = async (page: Page, text: string) => {
  const f = page.getByRole("form", { name: "Add a plan" });
  await (await mid(f.getByLabel("New plan"))).fill(text);
  await f.getByRole("button", { name: "Add", exact: true }).click();
};

const SHOTS = process.env.NORTH_SHOTS;
const PLAN = "Workout";

for (const phone of [true, false]) describe(phone ? "phone" : "desktop", () => {
  it("Scenario: A plan finished after its planned finish says late, not faster", async () => {
    const { page, errors, close } = await onDevice(phone);
    await startHour(page);                         // 15:10–16:10
    await addPlan(page, `${PLAN} 15:10-15:40`);     // planned 30 min, to finish by 15:40
    const row = page.getByTestId("win-plan").filter({ hasText: PLAN });
    // Two sessions of 10 and 15 minutes (25 < 30 planned), with a break between, done at 15:55.
    await (await mid(row.getByRole("button", { name: `Clock in to ${PLAN}`, exact: true }))).click();
    await page.clock.runFor(10 * 60_000);
    await (await mid(row.getByTestId("row-stop"))).click();
    await yesStarted(page);
    await page.getByTestId("stop-note").getByTestId("stop-later").click();
    await page.clock.runFor(20 * 60_000);
    await (await mid(row.getByRole("button", { name: `Clock in to ${PLAN}`, exact: true }))).click();
    await page.clock.runFor(15 * 60_000);
    await (await mid(row.getByTestId("row-complete"))).click();
    await yesStarted(page);
    await expect.poll(() => row.getByRole("checkbox").isChecked()).toBe(true);
    // It was "5 min faster" by clocked minutes; it finished 15 minutes after 15:40.
    expect(await row.getByTestId("plan-early").count()).toBe(0);
    expect(await row.getByTestId("plan-late").innerText()).toBe("Finished 15 min late, at 15:55");
    if (SHOTS) await (await mid(row)).screenshot({ path: `${SHOTS}/late110-${phone ? "phone" : "desktop"}.png` });
    expect(errors).toEqual([]);
    await close();
  });
});
