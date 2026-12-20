import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

// Slice 93 (Task 1): the Workspace tab is retired. Its money records live on Compass in one Money section with
// tabs (Transactions, Commitments, Accounts, Import); trips and Schengen stays live in Plan → Trips.
// Synthetic demo data only.
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

async function onDevice(phone: boolean) {
  const ctx = await (await launch()).newContext({ timezoneId: "America/New_York", ...(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" as const } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" as const }) });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  const offer = page.getByTestId("sync-sheet");
  if (await offer.waitFor({ timeout: 8_000 }).then(() => true, () => false)) { await offer.getByRole("button", { name: "Not now" }).click({ timeout: 3_000 }).catch(() => undefined); await offer.waitFor({ state: "detached" }); }
  const nav = phone ? page.locator("nav.bottomnav") : page.locator("aside.sidebar nav");
  const hub = page.getByTestId("money-hub");
  const tab = (name: string) => hub.getByRole("tab", { name, exact: true });
  const count = async () => Number((await page.getByTestId("money-summary").innerText()).match(/^(\d+) transactions/)![1]);
  return { page, errors, nav, hub, tab, count, close: () => ctx.close() };
}

describe("Compass money hub (slice 93)", () => {
  for (const phone of [true, false]) {
    const dev = phone ? "phone" : "desktop";
    describe(dev, () => {

    it("Scenario: Compass keeps every money record in one Money section and adds income or an expense in one tap", async () => {
      const { page, errors, nav, hub, tab, count, close } = await onDevice(phone);
      // No Workspace tab anywhere in the navigation.
      await expect(nav.getByRole("link", { name: /workspace/i }).count()).resolves.toBe(0);
      // Compass leads with 4 key numbers; the rest are folded under More numbers.
      for (const id of ["metric-net-liquidity", "metric-projected", "metric-daily", "metric-schengen"]) await expect(page.getByTestId(id).isVisible(), id).resolves.toBe(true);
      await expect(page.getByTestId("metric-debt").isVisible()).resolves.toBe(false);
      await page.getByTestId("more-metrics").locator("summary").click();
      await expect(page.getByTestId("metric-debt").isVisible()).resolves.toBe(true);
      // Money opens on Transactions.
      await hub.scrollIntoViewIfNeeded();
      await expect(tab("Transactions").getAttribute("aria-selected")).resolves.toBe("true");
      await shot(page, `money93-hub-${dev}`);
      // One tap opens Add, the new expense shows at once in the list and the count.
      const before = await count();
      await page.getByTestId("money-add").click();
      const form = page.getByRole("form", { name: "Add expense" });
      await form.getByLabel("Amount (USD)").fill("12.34");
      await form.getByLabel("Payee").fill("Synthetic Bakery");
      await form.getByRole("button", { name: "Add expense" }).click();
      await hub.getByText("Synthetic Bakery").first().waitFor();
      await expect.poll(count).toBe(before + 1);
      // Delete it again from the same list.
      await hub.getByRole("button", { name: /^Delete Synthetic Bakery/ }).click();
      await page.getByRole("dialog", { name: "Delete this transaction?" }).getByRole("button", { name: "Delete", exact: true }).click();
      await expect.poll(count).toBe(before);
      await expect(hub.getByText("Synthetic Bakery").count()).resolves.toBe(0);
      // Each tab shows its records: commitments, accounts and import.
      await tab("Commitments").click();
      await hub.getByRole("region", { name: /recurring commitments/i }).getByText("Rent (demo)").first().waitFor();
      await tab("Accounts").click();
      await hub.getByRole("region", { name: /accounts & balances/i }).waitFor();
      await tab("Import").click();
      await hub.getByLabel("Choose a file to import").waitFor({ state: "attached" });
      await shot(page, `money93-import-${dev}`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(phone ? 390 : 1280);
      expect(errors).toEqual([]);
      await close();
    }, 120_000);

    it("Scenario: An old Workspace link opens Money on Compass", async () => {
      const { page, errors, hub, tab, close } = await onDevice(phone);
      await page.evaluate(() => { location.hash = "#/workspace"; });
      await expect.poll(() => page.evaluate(() => location.hash)).toBe("#/today");
      await page.getByTestId("view-today").waitFor();
      await expect(tab("Transactions").getAttribute("aria-selected")).resolves.toBe("true");
      await expect.poll(() => hub.evaluate((e) => { const r = e.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; })).toBe(true);
      if (!phone) {
        // The tabs are one Tab stop; the arrow keys move between them.
        await tab("Transactions").focus();
        await page.keyboard.press("ArrowRight");
        await expect(tab("Commitments").getAttribute("aria-selected")).resolves.toBe("true");
        await expect(page.evaluate(() => document.activeElement?.textContent)).resolves.toBe("Commitments");
        await page.keyboard.press("End");
        await expect(tab("Import").getAttribute("aria-selected")).resolves.toBe("true");
        await expect(tab("Transactions").getAttribute("tabindex")).resolves.toBe("-1");
      }
      // Settings → Privacy now holds the workspace rename.
      await page.evaluate(() => { location.hash = "#/settings"; });
      await page.getByRole("button", { name: /rename workspace/i }).waitFor();
      expect(errors).toEqual([]);
      await close();
    }, 120_000);

    it("Scenario: Trips and Schengen stays live in Plan, and search opens them there", async () => {
      const { page, errors, nav, close } = await onDevice(phone);
      await nav.getByRole("link", { name: "Plan" }).click();
      await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Trips" }).click();
      const trips = page.getByTestId("plan-trips");
      await trips.getByRole("region", { name: /^trips$/i }).getByText("Synthport conference", { exact: true }).waitFor();
      await trips.getByRole("region", { name: /past schengen stays/i }).waitFor();
      await shot(page, `money93-trips-${dev}`);
      // From Compass, search finds the trip and opens Plan → Trips on it.
      await nav.getByRole("link", { name: "Compass" }).click();
      await page.getByTestId("view-today").waitFor();
      await page.getByRole("button", { name: /search and commands/i }).click();
      await page.getByLabel("Search records or type a command").fill("Synthport conference");
      await page.getByRole("option", { name: /Synthport conference/ }).first().click();
      await expect.poll(() => page.evaluate(() => location.hash)).toBe("#/plan");
      await page.getByTestId("plan-trips").getByText("Synthport conference", { exact: true }).waitFor();
      await expect(page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Trips" }).getAttribute("aria-pressed")).resolves.toBe("true");
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(phone ? 390 : 1280);
      expect(errors).toEqual([]);
      await close();
    }, 120_000);
    });
  }
});
