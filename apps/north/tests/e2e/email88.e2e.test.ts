import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page, Route } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

const KEY = "SYNT-HETI-CKEY-TEST-ONLY";
const ADDR = "owner@example.com";
const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };

/** NORTH's server stood in for by a fake (synthetic data only): keys in, Resend configured. */
function fakeServer(page: Page, start: { address: string | null }) {
  const s = { address: start.address, pending: null as string | null, sends: [] as Array<{ subject: string; text: string; file?: { name: string; base64: string } }> };
  void page.route("**/n/**", async (route: Route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace(/^\/n\//, "");
    const auth = (req.headers().authorization ?? "").replace(/^Bearer /, "");
    const body = req.postData() ? JSON.parse(req.postData()!) : {};
    const reply = (status: number, data: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });
    if (path === "status") return reply(200, { redis: true, qstash: true, keys: true, vapidPublicKey: "B" + "A".repeat(86) });
    if (auth !== KEY) return reply(401, { error: "The NORTH key on this device does not match Vercel." });
    if (path === "email/status") return reply(200, { configured: true, address: s.address, pending: s.pending, sentToday: s.sends.length, dayMax: 10 });
    if (path === "email/start") { s.pending = body.address; return reply(200, { pending: body.address }); }
    if (path === "email/send") { if (!s.address) return reply(409, { error: "Confirm an address first." }); s.sends.push(body); return reply(200, { ok: true, to: s.address }); }
    if (path === "email/remove") { s.address = null; return reply(200, { ok: true }); }
    return reply(200, { ok: true });
  });
  return s;
}

async function onDevice(phone: boolean, address: string | null = ADDR) {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.clock.install({ time: new Date("2027-03-01T15:10:00") });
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
async function toWindows(page: Page) {
  await page.evaluate(() => { location.hash = "#/plan"; });
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
  await page.getByTestId("view-windows").waitFor();
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
}
const addPlan = async (page: Page, text: string) => {
  const f = page.getByRole("form", { name: "Add a plan" });
  await (await mid(f.getByLabel("New plan"))).fill(text);
  await f.getByRole("button", { name: "Add", exact: true }).click();
};
const row = (page: Page, text: string) => page.getByTestId("win-plan").filter({ has: page.locator(".win-plan-main", { hasText: text }) });
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const noSideways = async (page: Page, phone: boolean) => { if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); };
const tall = async (l: Locator) => { expect((await l.boundingBox())!.height).toBeGreaterThanOrEqual(44); };

/** A 15:00–16:00 window today with one plan. */
async function windowWithPlan(page: Page, text: string) {
  await page.getByTestId("start-window").click();
  const st = page.getByTestId("start-sheet");
  await st.getByTestId("start-time").fill("15:00");
  await st.getByRole("button", { name: "1 h", exact: true }).click();
  await st.getByTestId("start-go").click();
  await addPlan(page, text);
  await row(page, text).waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
}
/** The next day at 15:10: NORTH is reopened on the Windows page. */
async function nextDay(page: Page) {
  await page.clock.fastForward("24:00:00");
  await page.evaluate(() => { location.hash = "#/today"; });
  await page.getByTestId("hero-story").waitFor();
  for (let i = 0; i < 3 && await page.getByRole("dialog").count(); i++) await page.keyboard.press("Escape");
  await toWindows(page);
}

// SYNTHETIC data only. Slice 88: Mon 1 Mar and Tue 2 Mar have windows; today is Wed 3 Mar.
for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`Email the past 7 or 30 days (slice 88) · ${dev}`, () => {
    it("Scenario: Emailing the past 7 days includes the days before today", async () => {
      const { page, server, errors, close } = await onDevice(phone);
      await toWindows(page);
      await windowWithPlan(page, "Review synthetic notes");
      await nextDay(page);
      await windowWithPlan(page, "Run synthetic errands");
      await nextDay(page);
      await windowWithPlan(page, "Focus synthetic block");
      await (await mid(page.getByTestId("email-windows-open"))).click();
      const sh = page.getByTestId("email-sheet");
      // Past 7 days is picked first and ends today.
      await expect(sh.getByTestId("email-range-past7").getAttribute("aria-pressed")).resolves.toBe("true");
      await expect(sh.getByTestId("email-range-past7").innerText()).resolves.toBe("Past 7 days");
      await expect(sh.getByTestId("email-summary").innerText()).resolves.toBe("Thu 25 Feb – Wed 3 Mar · 3 windows · 3 plans");
      const body = await sh.getByTestId("email-body").innerText();
      expect(body).toMatch(/^Mon 1 Mar\n15:00–16:00 .+\n  ● .*Review synthetic notes/);
      expect(body).toMatch(/Tue 2 Mar\n15:00–16:00 .+\n  ● .*Run synthetic errands/);
      expect(body).toMatch(/Wed 3 Mar\n15:00–16:00 .+\n  ● .*Focus synthetic block/);
      for (const r of ["past7", "week", "past30", "month"]) await tall(sh.getByTestId(`email-range-${r}`));
      await noSideways(page, phone);
      await shot(page, `e88-sheet-${dev}`);
      await sh.getByTestId("email-attach").uncheck();
      await (await mid(sh.getByTestId("email-send"))).click();
      await expect(sh.getByTestId("email-result").innerText()).resolves.toBe(`Sent to ${ADDR}. It arrives within a minute.`);
      expect(server.sends).toHaveLength(1);
      expect(server.sends[0]!.subject).toBe("NORTH windows · Thu 25 Feb – Wed 3 Mar");
      expect(server.sends[0]!.text).toMatch(/Review synthetic notes[\s\S]*Run synthetic errands[\s\S]*Focus synthetic block/);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Next 7 days and scheduled emails still look ahead", async () => {
      const { page, close } = await onDevice(phone);
      await toWindows(page);
      await windowWithPlan(page, "Review synthetic notes");
      await nextDay(page);
      await (await mid(page.getByTestId("email-windows-open"))).click();
      const sh = page.getByTestId("email-sheet");
      await sh.getByTestId("email-range-week").click();
      await expect(sh.getByTestId("email-range-week").innerText()).resolves.toBe("Next 7 days");
      await expect(sh.getByTestId("email-summary").innerText()).resolves.toBe("No windows in this range");
      await sh.getByTestId("email-range-past30").click();
      await expect(sh.getByTestId("email-summary").innerText()).resolves.toBe("Mon 1 Feb – Tue 2 Mar · 1 window · 1 plan");
      await close();
    });
  });
}
