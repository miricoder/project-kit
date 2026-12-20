import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page, Route } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

// Slice 90 (bug 3): a Settings tab holds what the rest of NORTH uses; Workspace keeps the records.
const KEY = "SYNT-HETI-CKEY-TEST-ONLY";
const ADDR = "owner@example.com";
const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

/** NORTH's server stood in for by a fake (synthetic data only). */
function fakeServer(page: Page) {
  void page.route("**/n/**", async (route: Route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace(/^\/n\//, "");
    const auth = (req.headers().authorization ?? "").replace(/^Bearer /, "");
    const reply = (status: number, data: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });
    if (path === "status") return reply(200, { redis: true, qstash: true, keys: true, vapidPublicKey: "B" + "A".repeat(86) });
    if (auth !== KEY) return reply(401, { error: "The NORTH key on this device does not match Vercel." });
    if (path === "email/status") return reply(200, { configured: true, address: ADDR, pending: null, sentToday: 0, dayMax: 10 });
    return reply(200, { ok: true });
  });
}

async function onDevice(phone: boolean) {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.clock.install({ time: new Date("2027-03-01T15:10:00") });
  fakeServer(page);
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  const offer = page.getByTestId("sync-sheet");
  if (await offer.waitFor({ timeout: 8_000 }).then(() => true, () => false)) { await offer.getByRole("button", { name: "Not now" }).click({ timeout: 3_000 }).catch(() => undefined); await offer.waitFor({ state: "detached" }); }
  return { page, errors, close: () => ctx.close() };
}
const navTo = async (page: Page, phone: boolean, label: string) => {
  const nav = phone ? page.locator("nav.bottomnav") : page.locator("aside.sidebar nav");
  await nav.getByRole("link", { name: label }).click();
};
const noSideways = async (page: Page, phone: boolean) => { if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); };

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`Settings tab (slice 90) · ${dev}`, () => {
    it("Scenario: Settings holds email, scheduled emails, sync, keys, notifications, assistant, data and appearance", async () => {
      const { page, errors, close } = await onDevice(phone);
      try {
        await navTo(page, phone, "Settings");
        await page.getByTestId("view-settings").waitFor();
        expect(page.url()).toMatch(/#\/settings$/);
        await expect(page.locator(".topbar h1").innerText()).resolves.toBe("Settings");
        for (const id of ["email-card", "email-schedules", "cloud-card", "keys-card", "notify-card", "assistant-card", "privacy-card", "appearance-card"])
          expect(await page.getByTestId(id).count(), id).toBe(1);
        const jump = page.getByRole("navigation", { name: "Settings sections" });
        for (const l of ["Email", "Scheduled emails", "Sync and devices", "Keys", "Notifications", "Assistant", "Data and privacy", "Appearance"])
          expect(await jump.getByRole("button", { name: l, exact: true }).count(), l).toBe(1);
        await expect(page.getByTestId("build-id").innerText()).resolves.toMatch(/NORTH version/);
        // The jump strip takes the owner to the section.
        await jump.getByRole("button", { name: "Data and privacy", exact: true }).click();
        await expect.poll(() => page.locator("#priv-h").evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; })).toBe(true);
        // Appearance switches the theme from Settings.
        const before = await page.evaluate(() => document.documentElement.dataset.theme);
        await (await mid(page.getByTestId("appearance-card").getByRole("button", { name: /use (light|dark) theme/i }))).click();
        expect(await page.evaluate(() => document.documentElement.dataset.theme)).not.toBe(before);
        await noSideways(page, phone);
        await page.evaluate(() => scrollTo(0, 0));
        await shot(page, `s90-settings-${dev}`);
        // The records (Compass → Money since slice 93) show no setup cards.
        await navTo(page, phone, "Compass");
        await page.getByTestId("money-hub").waitFor();
        for (const id of ["email-card", "email-schedules", "cloud-card", "notify-card", "assistant-card", "build-id"])
          expect(await page.getByTestId(id).count(), `Compass still shows ${id}`).toBe(0);
        expect(await page.locator("#priv-h").count()).toBe(0);
        for (const [tab, h] of [["Transactions", "exp-h"], ["Import", "imp-h"], ["Accounts", "acct-h"]] as const) {
          await page.getByRole("tab", { name: tab }).click();
          expect(await page.locator(`#${h}`).count(), h).toBe(1);
        }
        await noSideways(page, phone);
        await shot(page, `s90-nav-${dev}`);
        expect(errors).toEqual([]);
      } finally { await close(); }
    });

    it("Scenario: A key entered once in Settings is used by email and scheduled emails", async () => {
      const { page, errors, close } = await onDevice(phone);
      try {
        await navTo(page, phone, "Settings");
        const keys = page.getByTestId("keys-card");
        await expect(keys.getByRole("listitem").filter({ has: page.getByText("NORTH key", { exact: true }) }).innerText()).resolves.toMatch(/Set up/);
        await expect(page.getByTestId("email-sched-needs").count()).resolves.toBe(1);
        await expect(page.getByTestId("email-needs-server").count()).resolves.toBe(1);
        const card = page.getByTestId("cloud-card");
        await (await mid(card.getByText("Or sign in with the NORTH key"))).click();
        await card.getByTestId("cloud-key").fill(KEY);
        await card.getByRole("button", { name: "Sign in" }).click();
        await card.getByTestId("cloud-sync").waitFor();
        for (let i = 0; i < 3 && await page.getByRole("dialog").count(); i++) await page.keyboard.press("Escape");
        // The same key now serves email: the confirmed address shows without entering anything else.
        await page.getByTestId("email-confirmed").waitFor();
        await expect(page.getByTestId("email-address").innerText()).resolves.toBe(ADDR);
        for (const name of ["NORTH key", "Email", "Scheduled emails", "Phone alerts and Claude"])
          await expect(keys.getByRole("listitem").filter({ has: page.getByText(name, { exact: true }) }).innerText()).resolves.toMatch(/Ready/);
        expect(await keys.innerText()).not.toContain(KEY);
        await (await mid(keys)).scrollIntoViewIfNeeded();
        await shot(page, `s90-keys-${dev}`);
        expect(errors).toEqual([]);
      } finally { await close(); }
    });

    it("Scenario: Setting up email from a window opens Settings at the email section", async () => {
      const { page, errors, close } = await onDevice(phone);
      try {
        await page.evaluate(() => { location.hash = "#/plan"; });
        await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
        await page.getByTestId("view-windows").waitFor();
        if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
        await (await mid(page.getByTestId("email-windows-open"))).click();
        await (await mid(page.getByTestId("email-setup"))).click();
        await page.getByTestId("view-settings").waitFor();
        expect(page.url()).toMatch(/#\/settings$/);
        await expect.poll(() => page.locator("#email-h").evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; })).toBe(true);
        expect(errors).toEqual([]);
      } finally { await close(); }
    });
  });
}
