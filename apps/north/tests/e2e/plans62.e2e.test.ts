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

async function planAhead(phone: boolean, part: "day" | "far") {
  const { page, errors, close } = await onDevice(phone);
  const tag = phone ? "phone" : "desktop";
  await top(page);
  await page.getByTestId("plan-ahead-open").click();
  const pa = page.getByTestId("plan-ahead");
  await pa.waitFor();
  const title = () => pa.getByTestId("ahead-title").innerText();
  // It opens on tomorrow; the week's days are one tap away.
  expect(await title()).toBe("Thu, Mar 4");
  expect(await pa.getByTestId("ahead-day").allInnerTexts()).toEqual(["Tomorrow\n4", "Fri\n5", "Sat\n6", "Sun\n7", "Mon\n8", "Tue\n9", "Wed\n10"]);
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth);

  if (part === "day") {
    await pa.getByTestId("ahead-day").filter({ hasText: "Fri" }).click();
    expect(await title()).toBe("Fri, Mar 5");
    expect(await pa.getByTestId("ahead-window").count()).toBe(0);
    // A free slot opens the window sheet: name it and add a plan in it.
    await pa.getByTestId("ahead-slot").first().click();
    const sheet = page.getByTestId("window-sheet");
    await sheet.waitFor();
    await sheet.getByTestId("window-title").fill("Deep work");
    await sheet.getByLabel("New plan").fill("Draft the tax letter");
    await sheet.getByRole("button", { name: "Add plan" }).click();
    await (await mid(sheet.getByRole("button", { name: "Save", exact: true }))).click();
    await expect.poll(() => sheet.count()).toBe(0);
    const w = pa.getByTestId("ahead-window").filter({ hasText: "Deep work" });
    await w.waitFor();
    expect(await w.innerText()).toMatch(/Draft the tax letter/);
    // Another plan for Friday, in no window yet.
    await pa.getByTestId("ahead-input").fill("Call the landlord");
    await pa.getByRole("button", { name: "Add", exact: true }).click();
    await expect.poll(() => pa.getByTestId("ahead-msg").innerText()).toMatch(/^Added to .*Mar 5.*Put it in a window when you are ready\.$/);
    expect(await pa.getByTestId("ahead-loose").innerText()).toMatch(/Not in a window yet · 1[\s\S]*Call the landlord/);
    expect(await pa.getByTestId("ahead-sum").innerText()).toBe("1 window · 2 plans");
    expect(await pa.getByTestId("ahead-day").filter({ hasText: "Fri" }).getAttribute("aria-label")).toBe("Fri, Mar 5, planned");
    expect(await pa.getByTestId("ahead-coming").filter({ hasText: "Mar 5" }).innerText()).toMatch(/In 2 days\s*Fri, Mar 5\s*Deep work · 2 plans/);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/s62-${tag}-day.png` });
    // Tapping the window opens it again.
    await w.click();
    await page.getByTestId("window-sheet").waitFor();
    expect(await page.getByTestId("window-title").inputValue()).toBe("Deep work");
    await page.keyboard.press("Escape");
  } else {
    await pa.getByTestId("ahead-pick").click();
    await pa.getByTestId("ahead-picker").getByRole("button", { name: "Next year" }).click();
    expect(await title()).toBe("Fri, Mar 3, 2028");
    await pa.getByTestId("ahead-pick").click();
    await pa.getByTestId("ahead-date").fill("2027-06-12");
    await pa.getByTestId("ahead-picker").getByRole("button", { name: "Open" }).click();
    expect(await title()).toBe("Sat, Jun 12");
    await pa.getByTestId("ahead-input").fill("Book the moving van");
    await pa.getByRole("button", { name: "Add", exact: true }).click();
    const row = pa.getByTestId("ahead-coming").filter({ hasText: "Jun 12" });
    await row.waitFor();
    expect(await row.innerText()).toMatch(/In 3 months\s*Sat, Jun 12\s*1 plan/);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/s62-${tag}-far.png` });
    // From Coming up, back to it after looking at another day.
    await pa.getByTestId("ahead-day").first().click();
    await row.click();
    expect(await title()).toBe("Sat, Jun 12");
  }
  expect(await wide()).toBeLessThanOrEqual(phone ? 390 : 1280);
  expect(errors).toEqual([]);
  await close();
}

describe("slice 62: plan ahead", () => {
  for (const phone of [true, false]) {
    const d = phone ? "phone" : "desktop";
    it(`Scenario: Plan a window and plans for a day ahead (${d})`, async () => { await planAhead(phone, "day"); });
    it(`Scenario: Jump weeks, months or a year ahead and see what is coming up (${d})`, async () => { await planAhead(phone, "far"); });
  }
});
