import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

/** Synthetic demo at Wednesday 3 March 2027; the browser says its storage is not yet protected and agrees when asked. */
async function onDevice(phone: boolean) {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark", userAgent: IPHONE } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  await ctx.addInitScript(() => {
    let kept = false;
    Object.defineProperty(navigator.storage, "persisted", { value: async () => kept, configurable: true });
    Object.defineProperty(navigator.storage, "persist", { value: async () => { kept = true; return true; }, configurable: true });
  });
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.clock.install({ time: new Date("2027-03-03T15:10:00") });
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });
  return { page, errors, close: () => ctx.close() };
}
const nav = async (page: Page, phone: boolean, label: string) => { await (phone ? page.locator("nav.bottomnav") : page.locator("aside.sidebar nav")).getByRole("link", { name: label }).click(); };
const toStorage = async (page: Page, phone: boolean) => {
  await nav(page, phone, "Settings");
  const card = page.getByTestId("storage-card");
  await card.evaluate((e) => e.scrollIntoView({ block: "start" }));
  await card.getByTestId("storage-records").filter({ hasText: /\d/ }).waitFor();
  return card;
};
const kindRow = (page: Page, label: string) => page.getByTestId("mydata-kind").filter({ has: page.locator("b", { hasText: new RegExp(`^${label}$`) }) });
const addPlanToday = async (page: Page, phone: boolean, text: string) => {
  await nav(page, phone, "Plan");
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
  await page.getByTestId("view-windows").waitFor();
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
  const f = page.getByRole("form", { name: "Add a plan" });
  const add = f.getByRole("button", { name: "Add", exact: true });
  // A prompt that opens while typing (the live site's sync offer) can clear the box; type again if so.
  for (let i = 0; i < 5; i++) {
    await f.getByLabel("New plan").fill(text);
    await page.waitForTimeout(300);
    if (await add.isEnabled()) break;
  }
  await add.click();
  await page.getByText(text).first().waitFor();
};

describe("My data on this device (slices 97–99)", () => {
  for (const phone of [true, false]) {
    const dev = phone ? "phone" : "desktop";
    describe(dev, () => {
      it("Scenario: Settings shows how much NORTH stores on this device and where", async () => {
        const { page, errors, close } = await onDevice(phone);
        const card = await toStorage(page, phone);
        await expect(card.getByTestId("storage-records").innerText()).resolves.toMatch(/^\d+(\.\d)? (B|KB|MB)$/);
        await expect(card.innerText()).resolves.toMatch(/\d+ encrypted records/);
        const where = await card.getByTestId("storage-where").innerText();
        expect(where).toMatch(phone ? /iPhone · Safari/ : /Computer · web browser/);
        expect(where).toMatch(/north-vault/);
        expect(where).toMatch(/AES-256-GCM/);
        await expect(card.getByTestId("storage-persist").innerText()).resolves.toMatch(/Not yet/);
        await shot(page, `mydata97-storage-${dev}`);
        await card.getByTestId("storage-persist-ask").click();
        await expect(card.getByTestId("storage-persist").innerText()).resolves.toMatch(/^Yes/);
        // The count follows what is saved.
        const before = Number((await card.innerText()).match(/(\d+) encrypted records/)![1]);
        await addPlanToday(page, phone, "Synthetic storage check");
        const card2 = await toStorage(page, phone);
        await page.waitForFunction((n) => { const m = document.querySelector('[data-testid="storage-card"]')?.textContent?.match(/(\d+) encrypted records/); return !!m && Number(m[1]) === n + 1; }, before);
        await expect(card2.isVisible()).resolves.toBe(true);
        if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
        expect(errors).toEqual([]);
        await close();
      }, 150_000);

      it("Scenario: Open my data shows each record readable and as it is stored", async () => {
        const { page, errors, close } = await onDevice(phone);
        const card = await toStorage(page, phone);
        await card.getByTestId("mydata-open").click();
        const sheet = page.getByTestId("mydata");
        await kindRow(page, "Transactions").waitFor();
        await expect(kindRow(page, "Transactions").innerText()).resolves.toMatch(/7 ·/);
        await expect(kindRow(page, "Accounts").count()).resolves.toBe(1);
        await shot(page, `mydata98-kinds-${dev}`);
        await kindRow(page, "Transactions").click();
        await expect(page.getByTestId("mydata-record").count()).resolves.toBe(7);
        await page.getByTestId("mydata-record").filter({ hasText: "Cafe Synthetic" }).click();
        await expect(sheet.getByTestId("mydata-json").innerText()).resolves.toMatch(/"payee": "Cafe Synthetic"/);
        await shot(page, `mydata98-readable-${dev}`);
        await sheet.getByTestId("mydata-stored").click();
        const raw = await sheet.getByTestId("mydata-raw").filter({ hasText: "ciphertext" }).innerText();
        expect(raw).toMatch(/"id": "transactions\/t-cafe"/);
        expect(raw).toMatch(/"iv": "/);
        expect(raw).not.toMatch(/Cafe Synthetic/);
        await shot(page, `mydata98-stored-${dev}`);
        await sheet.getByTestId("mydata-back").click();
        await sheet.getByTestId("mydata-back").click();
        await kindRow(page, "Transactions").waitFor();
        expect(errors).toEqual([]);
        await close();
      }, 150_000);

      it("Scenario: Keep or remove records by date, with a preview, today kept safe and undo", async () => {
        const { page, errors, close } = await onDevice(phone);
        await addPlanToday(page, phone, "Synthetic cleanup check");
        const card = await toStorage(page, phone);
        await card.getByTestId("clean-open").click();
        const sheet = page.getByTestId("clean-sheet");
        // Remove transactions from 19 to 28 February.
        await sheet.getByTestId("clean-kind-plans").uncheck(); await sheet.getByTestId("clean-kind-windows").uncheck(); await sheet.getByTestId("clean-kind-costs").uncheck();
        await sheet.getByTestId("clean-kind-transactions").check();
        await sheet.getByTestId("clean-preset-custom").click();
        await sheet.getByTestId("clean-from").fill("2027-02-19");
        await sheet.getByTestId("clean-to").fill("2027-02-28");
        await expect(sheet.getByTestId("clean-preview").innerText()).resolves.toMatch(/3 records would be removed/);
        await expect(sheet.getByTestId("clean-count").innerText()).resolves.toMatch(/3 transactions · e\.g\. 2027-02-19 · Synthetic Market/);
        await shot(page, `mydata99-preview-${dev}`);
        await sheet.getByTestId("clean-apply").click();
        await expect(sheet.getByTestId("clean-done").innerText()).resolves.toBe("Removed 3 records.");
        await sheet.getByTestId("clean-undo").click();
        await expect(sheet.getByTestId("clean-preview").innerText()).resolves.toMatch(/3 records would be removed/);
        // Keep only 2020 for plans: today's plan is held back unless asked.
        await sheet.getByTestId("clean-kind-transactions").uncheck(); await sheet.getByTestId("clean-kind-plans").check();
        await sheet.getByTestId("clean-from").fill("2020-01-01");
        await sheet.getByTestId("clean-to").fill("2020-12-31");
        await sheet.getByTestId("clean-mode-keep").check();
        await expect(sheet.getByTestId("clean-preview").innerText()).resolves.toMatch(/Nothing would be removed/);
        await expect(sheet.getByTestId("clean-held").innerText()).resolves.toBe("1 record is from today or later and stays.");
        await expect(sheet.getByTestId("clean-apply").isDisabled()).resolves.toBe(true);
        await page.keyboard.press("Escape");
        // The undo put all 7 transactions back, and today's plan is still there.
        await card.getByTestId("mydata-open").click();
        await expect(kindRow(page, "Transactions").innerText()).resolves.toMatch(/7 ·/);
        await expect(kindRow(page, "Plans").innerText()).resolves.toMatch(/^Plans\s*1 ·/);
        await page.keyboard.press("Escape");
        // Remove for real and see it stay removed.
        await card.getByTestId("clean-open").click();
        await sheet.getByTestId("clean-kind-plans").uncheck(); await sheet.getByTestId("clean-kind-windows").uncheck(); await sheet.getByTestId("clean-kind-costs").uncheck();
        await sheet.getByTestId("clean-kind-transactions").check();
        await sheet.getByTestId("clean-preset-custom").click();
        await sheet.getByTestId("clean-from").fill("2027-02-19");
        await sheet.getByTestId("clean-to").fill("2027-02-28");
        await sheet.getByTestId("clean-apply").click();
        await sheet.getByRole("button", { name: "Done" }).click();
        await card.getByTestId("mydata-open").click();
        await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="mydata-kind"]')].some((e) => /^Transactions\s*4 ·/.test(e.textContent ?? "")));
        expect(errors).toEqual([]);
        await close();
      }, 150_000);
    });
  }
});
