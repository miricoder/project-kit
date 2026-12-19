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
/** A 15:00–16:00 window today with one plan that has an $18 planned cost. */
async function windowWithCost(page: Page) {
  await page.getByTestId("start-window").click();
  const st = page.getByTestId("start-sheet");
  await st.getByTestId("start-time").fill("15:00");
  await st.getByRole("button", { name: "1 h", exact: true }).click();
  await st.getByTestId("start-go").click();
  await addPlan(page, "Brunch with friends");
  await (await mid(row(page, "Brunch with friends").getByTestId("row-cost"))).click();
  const q = page.getByTestId("costs-quick");
  await q.getByTestId("cost-planned").click();
  await q.getByTestId("cost-what").fill("Brunch");
  await q.getByTestId("cost-amount").fill("18");
  await q.getByTestId("cost-save").click();
  await page.keyboard.press("Escape");
  await q.waitFor({ state: "detached" });
  await page.evaluate(() => window.scrollTo(0, 0));
}
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const noSideways = async (page: Page, phone: boolean) => { if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); };
const tall = async (l: Locator) => { expect((await l.boundingBox())!.height).toBeGreaterThanOrEqual(44); };

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`Email windows (slice 84) · ${dev}`, () => {
    it("Scenario: Email my windows for the next 7 days to my confirmed address", async () => {
      const { page, server, errors, close } = await onDevice(phone);
      await toWindows(page);
      await windowWithCost(page);
      await (await mid(page.getByTestId("email-windows-open"))).click();
      const sh = page.getByTestId("email-sheet");
      // Slice 88: the sheet opens on Past 7 days; the owner picks Next 7 days.
      await expect(sh.getByTestId("email-range-past7").getAttribute("aria-pressed")).resolves.toBe("true");
      await sh.getByTestId("email-range-week").click();
      await expect(sh.getByTestId("email-range-week").getAttribute("aria-pressed")).resolves.toBe("true");
      await expect(sh.getByTestId("email-range-window").count()).resolves.toBe(0);
      await expect(sh.getByTestId("email-subject").innerText()).resolves.toBe("NORTH windows · Wed 3 Mar – Tue 9 Mar");
      await expect(sh.getByTestId("email-summary").innerText()).resolves.toBe("Wed 3 Mar – Tue 9 Mar · 1 window · 1 plan");
      await expect(sh.getByTestId("email-body").innerText()).resolves.toMatch(/^Wed 3 Mar\n15:00–16:00 .+ · 0\/1 done\n  ● .*Brunch with friends/);
      await expect(sh.locator(".email-file").innerText()).resolves.toBe("📎 north-windows-2027-03-03.north · restore file, locked");
      // Send is held until the restore file has a password of 10+ characters.
      const send = sh.getByTestId("email-send");
      await expect(send.innerText()).resolves.toBe(`Send to ${ADDR}`);
      await expect(send.isDisabled()).resolves.toBe(true);
      await sh.getByTestId("email-pass").fill("short");
      await expect(send.isDisabled()).resolves.toBe(true);
      await sh.getByTestId("email-pass").fill("synthetic restore pw");
      await expect(send.isEnabled()).resolves.toBe(true);
      await tall(send); await tall(sh.getByTestId("email-range-today"));
      await noSideways(page, phone);
      await shot(page, `e84-sheet-${dev}`);
      await (await mid(send)).click();
      await expect(sh.getByTestId("email-result").innerText()).resolves.toBe(`Sent to ${ADDR}. It arrives within a minute.`);
      expect(server.sends).toHaveLength(1);
      const sent = server.sends[0]!;
      expect(sent.subject).toBe("NORTH windows · Wed 3 Mar – Tue 9 Mar");
      expect(sent.text).toMatch(/The attached file restores these windows in NORTH/);
      expect(sent.file!.name).toBe("north-windows-2027-03-03.north");
      // The file is locked: nothing readable from the windows is in it.
      const raw = Buffer.from(sent.file!.base64, "base64").toString("latin1");
      expect(raw).not.toMatch(/planItems|north-windows"/);
      expect(raw.length).toBeGreaterThan(100);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Plan costs stay out of the email unless I include them", async () => {
      const { page, server, close } = await onDevice(phone);
      await toWindows(page);
      await windowWithCost(page);
      await (await mid(page.getByTestId("email-windows-open"))).click();
      const sh = page.getByTestId("email-sheet");
      await expect(sh.getByTestId("email-costs").isChecked()).resolves.toBe(false);
      await expect(sh.getByTestId("email-body").innerText()).resolves.not.toMatch(/💵/);
      await sh.getByTestId("email-costs").check();
      await expect(sh.getByTestId("email-body").innerText()).resolves.toMatch(/      💵 \$18 planned\n/);
      await sh.getByTestId("email-costs").uncheck();
      await sh.getByTestId("email-attach").uncheck();
      await expect(sh.getByTestId("email-pass").count()).resolves.toBe(0);
      await (await mid(sh.getByTestId("email-send"))).click();
      await sh.getByTestId("email-result").waitFor();
      expect(server.sends[0]!.text).not.toMatch(/💵/);
      expect(server.sends[0]!.file).toBeUndefined();
      await close();
    });

    it("Scenario: No windows in the range means nothing to send", async () => {
      const { page, server, close } = await onDevice(phone);
      await toWindows(page);
      await expect(page.getByTestId("window-row").count()).resolves.toBe(0);
      await (await mid(page.getByTestId("email-windows-open"))).click();
      const sh = page.getByTestId("email-sheet");
      await sh.getByTestId("email-pass").fill("synthetic restore pw");
      for (const r of ["today", "past7", "week", "past30", "month"]) {
        await sh.getByTestId(`email-range-${r}`).click();
        await expect(sh.getByTestId("email-summary").innerText()).resolves.toBe("No windows in this range");
        await expect(sh.getByTestId("email-preview").count()).resolves.toBe(0);
        await expect(sh.getByTestId("email-send").isDisabled()).resolves.toBe(true);
        await expect(sh.getByTestId("email-mailapp").isDisabled()).resolves.toBe(true);
      }
      expect(server.sends).toHaveLength(0);
      await close();
    });

    it("Scenario: NORTH only emails an address I confirmed, at most 10 a day", async () => {
      const { page, server, close } = await onDevice(phone, null);
      await toWindows(page);
      await (await mid(page.getByTestId("email-windows-open"))).click();
      const sh = page.getByTestId("email-sheet");
      await expect(sh.getByTestId("email-send").count()).resolves.toBe(0);
      await expect(sh.getByTestId("email-setup").innerText()).resolves.toBe("Set up email");
      await sh.getByTestId("email-setup").click();
      const card = page.getByTestId("email-card");
      await card.waitFor();
      await expect(card.getByTestId("email-start").isDisabled()).resolves.toBe(true);
      await card.getByTestId("email-input").fill(ADDR);
      await tall(card.getByTestId("email-start"));
      await card.getByTestId("email-start").click();
      await expect(card.getByTestId("email-msg").innerText()).resolves.toBe(`Link sent to ${ADDR}. Open it on any device, then tap Check.`);
      await expect(card.getByTestId("email-pending").innerText()).resolves.toMatch(new RegExp(`Waiting for you to tap the link sent to ${ADDR}`));
      await noSideways(page, phone);
      await shot(page, `e84-confirm-${dev}`);
      // The owner taps the link in the email; NORTH's server now has the confirmed address.
      server.address = ADDR; server.pending = null;
      await card.getByTestId("email-check").click();
      await expect(card.getByTestId("email-address").innerText()).resolves.toBe(ADDR);
      await expect(card.getByTestId("email-confirmed").innerText()).resolves.toMatch(/At most 10 emails a day · 0 sent today/);
      expect(server.sends).toHaveLength(0);
      await close();
    });
  });
}
