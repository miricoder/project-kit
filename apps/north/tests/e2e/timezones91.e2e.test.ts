import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

// Slice 91 (Task 2): a window or plan naming a city in another time zone is noticed on the device,
// the owner is asked, and the city's time is used. The device here runs on New York time.
const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

async function onDevice(phone: boolean) {
  const ctx = await (await launch()).newContext({ timezoneId: "America/New_York", ...(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" as const } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" as const }) });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  const outside: string[] = [];
  page.on("request", (r) => { if (!r.url().startsWith(baseURL()) && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) outside.push(r.url()); });
  await page.clock.install({ time: new Date("2027-03-01T09:10:00-05:00") });
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  const offer = page.getByTestId("sync-sheet");
  if (await offer.waitFor({ timeout: 8_000 }).then(() => true, () => false)) { await offer.getByRole("button", { name: "Not now" }).click({ timeout: 3_000 }).catch(() => undefined); await offer.waitFor({ state: "detached" }); }
  const nav = phone ? page.locator("nav.bottomnav") : page.locator("aside.sidebar nav");
  await nav.getByRole("link", { name: "Plan" }).click();
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
  await page.getByTestId("view-windows").waitFor();
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
  return { page, errors, outside, close: () => ctx.close() };
}
const top = (page: Page) => page.evaluate(() => window.scrollTo(0, 0));
/** Start a window at 19:00 for an hour and open it. */
async function eveningWindow(page: Page) {
  await top(page);
  await page.getByTestId("start-window").click();
  const st = page.getByTestId("start-sheet");
  await st.getByTestId("start-time").fill("19:00");
  await st.getByRole("button", { name: "1 h", exact: true }).click();
  await st.getByTestId("start-go").click();
  await st.waitFor({ state: "detached" });
  const row = page.getByTestId("window-row").filter({ hasText: "19:00–20:00" });
  await (await mid(row.locator(".window-head"))).click();
  return page.getByTestId("window-sheet");
}
const noSideways = async (page: Page, phone: boolean) => { if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); };

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`City time zones (slice 91) · ${dev}`, () => {
    it("Scenario: A window naming a city in another time zone asks and uses that city's time", async () => {
      const { page, errors, outside, close } = await onDevice(phone);
      try {
        const sheet = await eveningWindow(page);
        await sheet.getByTestId("window-title").fill("Dinner in Rome");
        const offer = sheet.getByTestId("tz-offer");
        await expect(offer.innerText()).resolves.toMatch(/Rome is 6 h ahead of you\. Use Rome time for this window\?/);
        await shot(page, `91-offer-${dev}`);
        await offer.getByRole("button", { name: "Use Rome time" }).click();
        // The times I gave are read as Rome time: 19:00 in Rome is 13:00 here.
        await expect(sheet.getByTestId("tz-badge").innerText()).resolves.toMatch(/Rome 19:00–20:00 · your 13:00–14:00/);
        await expect(sheet.getByLabel("Starts (Rome)").inputValue()).resolves.toBe("19:00");
        await noSideways(page, phone);
        await sheet.getByRole("button", { name: "Save", exact: true }).click();
        const row = page.getByTestId("window-row").filter({ hasText: "Dinner in Rome" });
        await expect(row.locator(".window-time").innerText()).resolves.toBe("13:00");
        await expect(row.getByTestId("tz-line").innerText()).resolves.toMatch(/Rome 19:00–20:00 · your 13:00–14:00/);
        await shot(page, `91-row-${dev}`);
        // Reopened, it still shows Rome's clock; nothing asked again, and nothing left the device.
        await (await mid(row.locator(".window-head"))).click();
        await expect(page.getByTestId("window-sheet").getByLabel("Starts (Rome)").inputValue()).resolves.toBe("19:00");
        await expect(page.getByTestId("tz-offer").count()).resolves.toBe(0);
        expect(outside).toEqual([]);
        expect(errors).toEqual([]);
      } finally { await close(); }
    });

    it("Scenario: Keep my time stays quiet, and a city in my own time zone never asks", async () => {
      const { page, errors, close } = await onDevice(phone);
      try {
        let sheet = await eveningWindow(page);
        await sheet.getByTestId("window-title").fill("Lunch in Boston");
        await page.waitForTimeout(200);
        await expect(sheet.getByTestId("tz-offer").count()).resolves.toBe(0);
        await sheet.getByTestId("window-title").fill("Call the Tokyo team");
        await sheet.getByTestId("tz-offer").getByRole("button", { name: "Keep my time" }).click();
        await expect(sheet.getByTestId("tz-offer").count()).resolves.toBe(0);
        await sheet.getByRole("button", { name: "Save", exact: true }).click();
        const row = page.getByTestId("window-row").filter({ hasText: "Call the Tokyo team" });
        await expect(row.locator(".window-time").innerText()).resolves.toBe("19:00");
        await expect(page.getByTestId("tz-notice").count()).resolves.toBe(0);
        await (await mid(row.locator(".window-head"))).click();
        sheet = page.getByTestId("window-sheet");
        await sheet.waitFor();
        await expect(sheet.getByTestId("tz-offer").count()).resolves.toBe(0);
        expect(errors).toEqual([]);
      } finally { await close(); }
    });

    it("Scenario: Opening Windows notices a plan naming a city in another time zone", async () => {
      const { page, errors, close } = await onDevice(phone);
      try {
        const f = page.getByRole("form", { name: "Add a plan" });
        await (await mid(f.getByLabel("New plan"))).fill("Pitch call with Tokyo office");
        await f.getByRole("button", { name: "Add", exact: true }).click();
        const notice = page.getByTestId("tz-notice");
        await expect(notice.innerText()).resolves.toMatch(/Tokyo is 14 h ahead of you\.[\s\S]*Use Tokyo time/);
        await noSideways(page, phone);
        await shot(page, `91-notice-${dev}`);
        await notice.getByRole("button", { name: "Use Tokyo time" }).click();
        await expect(page.getByTestId("windows-msg").innerText()).resolves.toMatch(/now runs on Tokyo time/);
        await expect(page.getByTestId("tz-notice").count()).resolves.toBe(0);
        expect(errors).toEqual([]);
      } finally { await close(); }
    });
  });
}
