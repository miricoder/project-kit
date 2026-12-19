import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page, Route } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

const KEY = "SYNT-HETI-CKEY-TEST-ONLY";
const ADDR = "owner@example.com";
const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };

const CODE = "482913";
/** NORTH's server stood in for by a fake (synthetic data only): Resend configured, a code of 482913 in the email. */
function fakeServer(page: Page, start: { address: string | null }) {
  const s = { address: start.address, pending: null as string | null, tries: 0, verifies: [] as string[] };
  void page.route("**/n/**", async (route: Route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace(/^\/n\//, "");
    const auth = (req.headers().authorization ?? "").replace(/^Bearer /, "");
    const body = req.postData() ? JSON.parse(req.postData()!) : {};
    const reply = (status: number, data: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });
    if (path === "status") return reply(200, { redis: true, qstash: true, keys: true, vapidPublicKey: "B" + "A".repeat(86) });
    if (auth !== KEY) return reply(401, { error: "The NORTH key on this device does not match Vercel." });
    if (path === "email/status") return reply(200, { configured: true, address: s.address, pending: s.pending, sentToday: 0, dayMax: 10 });
    if (path === "email/start") { s.pending = body.address; s.tries = 0; return reply(200, { pending: body.address }); }
    if (path === "email/verify") {
      s.verifies.push(body.code);
      if (!s.pending) return reply(410, { error: "That code has expired. Send a new link." });
      if (String(body.code).replace(/\D/g, "") === CODE) { s.address = s.pending; s.pending = null; return reply(200, { ok: true, address: s.address }); }
      s.tries++;
      if (s.tries >= 5) { s.pending = null; return reply(429, { error: "Too many wrong codes. Send a new link." }); }
      return reply(400, { error: `That code is not right. ${5 - s.tries} ${5 - s.tries === 1 ? "try" : "tries"} left.` });
    }
    return reply(200, { ok: true });
  });
  return s;
}

async function onDevice(phone: boolean, address: string | null = ADDR) {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.clock.install({ time: new Date("2027-03-03T15:10:00") });
  const server = fakeServer(page, { address });
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  // NORTH offers to sync this device right after the passphrase; the owner says Not now.
  const offer = page.getByTestId("sync-sheet");
  if (await offer.waitFor({ timeout: 8_000 }).then(() => true, () => false)) { await offer.getByRole("button", { name: "Not now" }).click({ timeout: 3_000 }).catch(() => undefined); await offer.waitFor({ state: "detached" }); }
  // Sign this device in to NORTH's server with the NORTH key.
  await page.evaluate(() => { location.hash = "#/workspace"; });
  const card = page.getByTestId("cloud-card");
  await (await mid(card.getByText("Or sign in with the NORTH key"))).click();
  await card.getByTestId("cloud-key").fill(KEY);
  await card.getByRole("button", { name: "Sign in" }).click();
  await card.getByTestId("cloud-sync").waitFor();
  for (let i = 0; i < 3 && await page.getByRole("dialog").count(); i++) await page.keyboard.press("Escape");
  return { page, server, errors, close: () => ctx.close() };
}
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const noSideways = async (page: Page, phone: boolean) => { if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); };
const tall = async (l: Locator) => { expect((await l.boundingBox())!.height).toBeGreaterThanOrEqual(44); };
/** Workspace → Email with a confirmation link and code sent to owner@example.com. */
async function waiting(page: Page) {
  await page.evaluate(() => { location.hash = "#/workspace"; });
  const card = page.getByTestId("email-card");
  await (await mid(card)).waitFor();
  await card.getByTestId("email-input").fill(ADDR);
  await card.getByTestId("email-start").click();
  await card.getByTestId("email-code-form").waitFor();
  return card;
}

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`Confirm my email with a code (slice 87) · ${dev}`, () => {
    it("Scenario: A confirmation code works when the link in the email cannot be tapped", async () => {
      const { page, server, errors, close } = await onDevice(phone, null);
      const card = await waiting(page);
      await expect(card.getByTestId("email-pending").innerText()).resolves.toMatch(new RegExp(`Waiting for you to tap the link sent to ${ADDR}`));
      await expect(card.getByText("Link does nothing? Type the 6-digit code from the email").count()).resolves.toBe(1);
      await expect(card.getByTestId("email-spam-hint").innerText()).resolves.toBe("Can't find the email? Look in Spam and mark it Not spam. Gmail turns links off there, so the button does nothing.");
      const go = card.getByTestId("email-code-go");
      await expect(go.isDisabled()).resolves.toBe(true);
      await card.getByTestId("email-code").fill("48291");
      await expect(go.isDisabled()).resolves.toBe(true);
      await card.getByTestId("email-code").fill("482 913");
      await expect(go.isEnabled()).resolves.toBe(true);
      await tall(go); await tall(card.getByTestId("email-code"));
      await noSideways(page, phone);
      await shot(page, `c87-code-${dev}`);
      await go.click();
      await expect(card.getByTestId("email-address").innerText()).resolves.toBe(ADDR);
      await expect(card.getByTestId("email-msg").innerText()).resolves.toBe(`Confirmed: NORTH emails your windows to ${ADDR}.`);
      await expect(card.getByTestId("email-code-form").count()).resolves.toBe(0);
      expect(server.verifies).toEqual(["482 913"]);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: A wrong code is refused, and five wrong codes end it", async () => {
      const { page, server, close } = await onDevice(phone, null);
      const card = await waiting(page);
      await card.getByTestId("email-code").fill("000000");
      await card.getByTestId("email-code-go").click();
      await expect(card.getByTestId("email-msg").innerText()).resolves.toBe("That code is not right. 4 tries left.");
      await expect(card.getByTestId("email-address").count()).resolves.toBe(0);
      for (const left of ["3 tries", "2 tries", "1 try"]) {
        await card.getByTestId("email-code-go").click();
        await expect(card.getByTestId("email-msg").innerText()).resolves.toBe(`That code is not right. ${left} left.`);
      }
      await card.getByTestId("email-code-go").click();
      await expect(card.getByTestId("email-msg").innerText()).resolves.toBe("Too many wrong codes. Send a new link.");
      // The waiting link and code are gone; NORTH offers a new link.
      await card.getByTestId("email-code-form").waitFor({ state: "detached" });
      await expect(card.getByTestId("email-start").innerText()).resolves.toBe("Send confirmation link");
      expect(server.verifies).toHaveLength(5);
      await close();
    });

    it("Scenario: Coming back to NORTH after tapping the link shows the address confirmed", async () => {
      const { page, server, close } = await onDevice(phone, null);
      const card = await waiting(page);
      // The owner leaves NORTH, taps the link in the email, and comes back: no Check needed.
      server.address = ADDR; server.pending = null;
      await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
      await expect(card.getByTestId("email-address").innerText()).resolves.toBe(ADDR);
      await expect(card.getByTestId("email-code-form").count()).resolves.toBe(0);
      await close();
    });
  });
}
