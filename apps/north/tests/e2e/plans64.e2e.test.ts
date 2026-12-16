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

const SHOTS = process.env.NORTH_SHOTS;

/** Plan ahead → Friday → a free slot → Several days, Fri Mar 5 09:00 to Wed Mar 10 18:00, with a plan. */
async function makeTrip(page: Page) {
  await top(page);
  await page.getByTestId("plan-ahead-open").click();
  const pa = page.getByTestId("plan-ahead");
  await pa.getByTestId("ahead-day").filter({ hasText: "Fri" }).click();
  await pa.getByTestId("ahead-slot").first().click();
  const sheet = page.getByTestId("window-sheet");
  await sheet.waitFor();
  const days = sheet.getByTestId("window-days");
  await days.getByRole("button", { name: "Several days" }).click();
  await sheet.getByTestId("window-to").fill("2027-03-10");
  await sheet.getByTestId("window-start").fill("09:00");
  await sheet.getByTestId("window-end").fill("18:00");
  await sheet.getByTestId("window-title").fill("Hyrox Glasgow");
  expect(await sheet.getByTestId("window-span-sum").innerText()).toBe("6 days · Mar 5 09:00 – Mar 10 18:00");
  await sheet.getByLabel("New plan").fill("Buy race ticket");
  await sheet.getByRole("button", { name: "Add plan" }).click();
  await (await mid(sheet.getByRole("button", { name: "Save", exact: true }))).click();
  await expect.poll(() => sheet.count()).toBe(0);
  return pa;
}

async function severalDays(phone: boolean, part: "plan" | "days") {
  const { page, errors, close } = await onDevice(phone);
  const tag = phone ? "phone" : "desktop";
  const pa = await makeTrip(page);
  const banner = pa.getByTestId("span-banner");
  if (part === "plan") {
    await banner.waitFor();
    expect(await banner.innerText()).toMatch(/^Day 1 of 6\s*Hyrox Glasgow\s*Mar 5 09:00 – Mar 10 18:00 · 0 of 1 plan done/);
    expect(await pa.getByTestId("ahead-coming").filter({ hasText: "Mar 5" }).innerText()).toMatch(/In 2 days\s*Fri, Mar 5\s*Hyrox Glasgow · 6 days · 1 plan/);
    // Another day of it shows it too.
    await pa.getByTestId("ahead-day").filter({ hasText: "Mon" }).click();
    expect(await banner.innerText()).toMatch(/^Day 4 of 6/);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/s64-${tag}-ahead.png` });
    // Opening it again shows Several days with the same days and times, and its plan.
    await banner.click();
    await page.getByTestId("window-page").getByTestId("wp-edit").click();   // slice 66: the banner opens the window's page; Edit opens its sheet
    const sheet = page.getByTestId("window-sheet");
    await sheet.waitFor();
    expect(await sheet.getByTestId("window-days").getByRole("button", { name: "Several days" }).getAttribute("aria-pressed")).toBe("true");
    expect([await sheet.getByTestId("window-day").inputValue(), await sheet.getByTestId("window-to").inputValue(),
      await sheet.getByTestId("window-start").inputValue(), await sheet.getByTestId("window-end").inputValue()]).toEqual(["2027-03-05", "2027-03-10", "09:00", "18:00"]);
    expect(await sheet.getByTestId("sheet-plan").allInnerTexts()).toEqual([expect.stringMatching(/Buy race ticket/)]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/s64-${tag}-sheet.png` });
    await page.keyboard.press("Escape");
  } else {
    await page.keyboard.press("Escape");
    await expect.poll(() => pa.count()).toBe(0);
    await top(page);
    for (let k = 0; k < 4; k++) await page.getByRole("button", { name: "Next day" }).click();
    await expect.poll(() => page.getByTestId("windows-date").innerText()).toMatch(/Sun Mar 7/);
    const b = page.getByTestId("span-banners").getByTestId("span-banner");
    expect(await b.innerText()).toMatch(/^Day 3 of 6\s*Hyrox Glasgow\s*Mar 5 09:00 – Mar 10 18:00 · 0 of 1 plan done\s*Fri\s*Sat\s*Sun\s*Mon\s*Tue\s*Wed$/);
    expect(await b.locator(".span-days .on").innerText()).toBe("Sun");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/s64-${tag}-day.png` });
    // It opens the window; switched back to one day, Sunday no longer shows it.
    await b.click();
    await page.getByTestId("window-page").getByTestId("wp-edit").click();
    const sheet = page.getByTestId("window-sheet");
    await sheet.getByTestId("window-days").getByRole("button", { name: "One day" }).click();
    await (await mid(sheet.getByRole("button", { name: "Save", exact: true }))).click();
    await expect.poll(() => page.getByTestId("span-banner").count()).toBe(0);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(phone ? 390 : 1280);
  expect(errors).toEqual([]);
  await close();
}

describe("slice 64: windows over several days", () => {
  for (const phone of [true, false]) {
    const d = phone ? "phone" : "desktop";
    it(`Scenario: Plan a window over several days with times (${d})`, async () => { await severalDays(phone, "plan"); });
    it(`Scenario: Each day of a several-day window shows it (${d})`, async () => { await severalDays(phone, "days"); });
  }
});
