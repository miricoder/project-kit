import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

/** Phone- or desktop-sized synthetic demo workspace on Compass at Wednesday 3 March 2027. */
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
  return { page, errors, close: () => ctx.close() };
}
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false }); };
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const dollars = (s: string) => Number(s.replace(/[^0-9.-]/g, ""));

describe("Compass money story (slice 80)", () => {
  for (const phone of [true, false]) {
    const tag = phone ? "phone" : "desktop";

    it(`Scenario: The money story says what you keep this year (${tag})`, async () => {
      const { page, errors, close } = await onDevice(phone);
      const ms = page.getByTestId("money-story");
      await ms.waitFor();
      // It comes first on Compass, before the older 6-month story.
      const [msTop, heroTop] = await Promise.all([ms.boundingBox(), page.getByTestId("hero-story").boundingBox()]);
      expect(msTop!.y).toBeLessThan(heroTop!.y);
      await expect(ms.getByTestId("ms-headline").textContent()).resolves.toMatch(/^You (keep \$[\d,]+, about \$[\d,]+ a day|spend \$[\d,]+ more than comes in)/);
      await expect(ms.innerText()).resolves.toMatch(/The story of 2027/i);
      // One sentence, not split into a column (an older ".money-head" grid style once broke it into three lines).
      await expect(ms.getByTestId("ms-headline").evaluate((e) => getComputedStyle(e).display)).resolves.toBe("block");
      await expect(ms.getByTestId("ms-bars").innerText()).resolves.toMatch(/Income[\s\S]*\$[\d,]+[\s\S]*Spending[\s\S]*\$[\d,]+/);
      await expect(ms.getByTestId("ms-balances").innerText()).resolves.toMatch(/Cash & checking[\s\S]*Cards owed[\s\S]*Net liquid/);
      const years = ms.getByTestId("ms-year");
      await expect(years.count()).resolves.toBe(2);
      await years.nth(1).click();
      await expect(ms.innerText()).resolves.toMatch(/The story of 2028/i);
      await years.nth(0).click();
      expect(await noSideScroll(page)).toBe(true);
      await ms.scrollIntoViewIfNeeded();
      await shot(page, `p80-story-${tag}`);
      expect(errors).toEqual([]);
      await close();
    });

    it(`Scenario: The money story says what you keep this year — daily living and rent not counted yet (${tag})`, async () => {
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      await page.clock.install({ time: new Date("2027-03-03T15:10:00") });
      await page.goto(baseURL() + "/");
      await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
      await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
      await page.getByRole("button", { name: /start an empty workspace/i }).click();
      await page.getByTestId("view-today").waitFor();
      await expect(page.getByTestId("money-story").count()).resolves.toBe(0);   // an empty workspace shows Get started instead
      const nav = async (to: string) => { await (phone ? page.locator(".bottomnav").getByRole("link", { name: to }) : page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: to })).click(); };
      await page.getByRole("tab", { name: "Accounts" }).click();   // Compass → Money → Accounts (slice 93)
      const card = page.getByRole("region", { name: /accounts & balances/i });
      await card.getByLabel("Opening balance for Checking").fill("5000");
      await card.getByRole("button", { name: /save balances/i }).click();
      await nav("Compass");
      const missing = page.getByTestId("ms-missing");
      await expect(missing.innerText()).resolves.toMatch(/Not counted yet[\s\S]*Daily living[\s\S]*No rent or home costs/i);
      await page.getByTestId("ms-living").fill("100");
      await page.getByTestId("ms-living-save").click();
      // Mar 4 to Dec 31 is 303 days at $100.
      await expect(page.getByTestId("ms-headline").textContent()).resolves.toBe("You spend $30,300 more than comes in, about $83 a day.");
      await expect(page.getByTestId("ms-living").count()).resolves.toBe(0);
      await page.getByTestId("ms-add-rent").click();
      await page.getByRole("tab", { name: "Commitments", selected: true }).waitFor();
      await expect.poll(() => page.locator("#com-h").evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.top < window.innerHeight; })).toBe(true);
      expect(errors).toEqual([]);
      await ctx.close();
    });

    it(`Scenario: Income streams show their type and every rate (${tag})`, async () => {
      const { page, errors, close } = await onDevice(phone);
      const inc = page.getByTestId("ms-income");
      await inc.getByTestId("ms-rate").filter({ hasText: "Year" }).click();
      const year1 = dollars(await inc.getByTestId("ms-income-total").innerText());
      await inc.getByTestId("ms-rate").filter({ hasText: "Hour" }).click();
      const hour1 = dollars(await inc.getByTestId("ms-income-total").innerText());
      expect(year1).toBeGreaterThan(50_000);
      expect(hour1).toBeGreaterThan(10);
      expect(hour1).toBeLessThan(year1 / 1000);
      await expect(inc.getByTestId("ms-stream").innerText()).resolves.toMatch(/Salary \(demo\)\s*Type\?/);
      // Label the salary as W-2.
      await inc.getByTestId("ms-income-open").click();
      const sheet = page.getByTestId("income-sheet");
      await expect(sheet.getByTestId("stream-row").first().innerText()).resolves.toMatch(/Hour[\s\S]*Day[\s\S]*Week[\s\S]*Month[\s\S]*Year/);
      await sheet.getByTestId("stream-type").selectOption("W-2");
      await expect(sheet.getByTestId("stream-msg").innerText()).resolves.toBe("Saved as W-2.");
      // Add a side hustle paid by the hour, before tax: $50 × 10 h a week, 30% set aside → $35 an hour kept.
      await sheet.getByTestId("ms-add-stream-sheet").click();
      await sheet.getByTestId("stream-name").fill("Weekend coaching");
      await sheet.getByTestId("stream-new-type").selectOption("Side hustle");
      await sheet.getByTestId("stream-amount").fill("50");
      await sheet.getByTestId("stream-per").selectOption("hour");
      await sheet.getByTestId("stream-hours").fill("10");
      await sheet.getByTestId("stream-before").click();
      await sheet.getByTestId("stream-pct").fill("30");
      await sheet.getByTestId("stream-save").click();
      await expect(sheet.getByTestId("stream-msg").innerText()).resolves.toMatch(/Weekend coaching added/);
      await expect(sheet.getByTestId("stream-row").count()).resolves.toBe(2);
      const coach = sheet.getByTestId("stream-row").filter({ hasText: "Weekend coaching" });
      await expect(coach.innerText()).resolves.toMatch(/Hour\s*\$35[\s\S]*Week\s*\$350[\s\S]*Year\s*\$18,200/);
      await expect(coach.innerText()).resolves.toMatch(/30% set aside/);
      await expect(sheet.getByTestId("stream-total").innerText()).resolves.toMatch(/All streams/);
      await shot(page, `p80-income-${tag}`);
      await page.keyboard.press("Escape");
      await sheet.waitFor({ state: "detached" });
      // The card shows both streams with their types, and the hourly total rose by $35.
      await expect(inc.getByTestId("ms-stream").allInnerTexts()).resolves.toEqual([expect.stringMatching(/Salary \(demo\)\s*W-2/), expect.stringMatching(/Weekend coaching\s*Side hustle\s*\$35/)]);
      expect(dollars(await inc.getByTestId("ms-income-total").innerText())).toBe(hour1 + 35);
      await expect(inc.getByTestId("ms-income-total").innerText()).resolves.toMatch(/an hour, all streams/);
      // The rate choice and the new stream survive a reload.
      await page.reload();
      await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
      await page.getByRole("button", { name: /^unlock/i }).click();
      await page.getByTestId("money-story").waitFor();
      await expect(page.getByTestId("ms-income").getByTestId("ms-income-total").innerText()).resolves.toMatch(/an hour/);
      await expect(page.getByTestId("ms-stream").count()).resolves.toBe(2);
      expect(await noSideScroll(page)).toBe(true);
      expect(errors).toEqual([]);
      await close();
    });

    it(`Scenario: Spending past, now and next (${tag})`, async () => {
      const { page, errors, close } = await onDevice(phone);
      const sp = page.getByTestId("ms-spend");
      const classes = await sp.getByTestId("ms-class").allInnerTexts();
      expect(classes.length).toBeGreaterThan(3);
      const amounts = classes.map(dollars);
      expect([...amounts].sort((a, b) => b - a)).toEqual(amounts);   // most to least
      await expect(sp.innerText()).resolves.toMatch(/^Spending, most to least[\s\S]*Most[\s\S]*(Medium|Least)/i);
      await expect(page.getByTestId("ms-pnn").innerText()).resolves.toMatch(/Past · 2027 so far[\s\S]*spent[\s\S]*Now · rest of Mar[\s\S]*due[\s\S]*Next · 2028[\s\S]*planned/);
      await expect(page.getByTestId("ms-next-trip").innerText()).resolves.toMatch(/^Next: Synthport conference · /);
      // Tap the biggest class: the sheet opens on it, with what makes it up.
      await sp.getByTestId("ms-class").first().click();
      const sheet = page.getByTestId("spend-sheet");
      const first = sheet.getByTestId("spend-class").first();
      await expect(first.locator("details").getAttribute("open")).resolves.not.toBeNull();
      await expect(first.getByTestId("spend-group").count()).resolves.toBeGreaterThan(0);
      await expect(sheet.getByTestId("spend-summary").innerText()).resolves.toMatch(/over 365 days · \$[\d,]+ a day · \d+% of income/);
      await sheet.getByTestId("spend-tab").filter({ hasText: "Now" }).click();
      await expect(sheet.getByTestId("spend-summary").innerText()).resolves.toMatch(/over 28 days/);   // Mar 4 to Mar 31
      await sheet.getByTestId("spend-tab").filter({ hasText: "Past" }).click();
      await expect(sheet.getByTestId("spend-summary").innerText()).resolves.toMatch(/over 62 days/);   // Jan 1 to Mar 3
      await sheet.getByTestId("spend-tab").filter({ hasText: "Next" }).click();
      await expect(sheet.getByTestId("spend-summary").innerText()).resolves.toMatch(/over 366 days/);  // 2028 is a leap year
      expect(await noSideScroll(page)).toBe(true);
      await shot(page, `p80-spend-${tag}`);
      expect(errors).toEqual([]);
      await close();
    });
  }
});
