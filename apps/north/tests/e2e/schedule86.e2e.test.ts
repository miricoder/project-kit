import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page, Route } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

const KEY = "SYNT-HETI-CKEY-TEST-ONLY";
const ADDR = "owner@example.com";
const PASS = "synthetic restore pw";
const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };
type Item = { key: string; at: number; subject: string; text: string; file?: { name: string; base64: string } };

/** NORTH's server stood in for by a fake (synthetic data only): a confirmed address, QStash on. */
function fakeServer(page: Page) {
  const s = { uploads: [] as Item[][], log: [] as Array<{ key: string; at: number; ok: boolean; error?: string; sentAt: number }> };
  void page.route("**/n/**", async (route: Route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace(/^\/n\//, "");
    const auth = (req.headers().authorization ?? "").replace(/^Bearer /, "");
    const body = req.postData() ? JSON.parse(req.postData()!) : {};
    const reply = (status: number, data: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });
    if (path === "status") return reply(200, { redis: true, qstash: true, keys: true, vapidPublicKey: "B" + "A".repeat(86) });
    if (auth !== KEY) return reply(401, { error: "The NORTH key on this device does not match Vercel." });
    if (path === "email/status") return reply(200, { configured: true, address: ADDR, pending: null, sentToday: 0, dayMax: 10, canSchedule: true, scheduled: (s.uploads.at(-1) ?? []).map((i) => ({ key: i.key, at: i.at })), log: s.log });
    if (path === "email/schedule") { s.uploads.push(body.items); return reply(200, { ok: true, scheduled: body.items.length }); }
    if (path === "email/send") return reply(200, { ok: true, to: ADDR });
    return reply(200, { ok: true });
  });
  return s;
}

async function onDevice(phone: boolean) {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.clock.install({ time: new Date("2027-03-03T15:10:00") });
  const server = fakeServer(page);
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  const offer = page.getByTestId("sync-sheet");
  if (await offer.waitFor({ timeout: 8_000 }).then(() => true, () => false)) { await offer.getByRole("button", { name: "Not now" }).click({ timeout: 3_000 }).catch(() => undefined); await offer.waitFor({ state: "detached" }); }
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
  await page.getByTestId("win-plan").filter({ hasText: text }).first().waitFor();
};
/** A 15:00–16:00 window today (live at 15:10) with one plan. Returns the window's name. */
async function windowWithPlan(page: Page): Promise<string> {
  await page.getByTestId("start-window").click();
  const st = page.getByTestId("start-sheet");
  await st.getByTestId("start-time").fill("15:00");
  await st.getByRole("button", { name: "1 h", exact: true }).click();
  await st.getByTestId("start-go").click();
  await addPlan(page, "Synthetic draft");
  return ((await page.locator(".win-hero-open").getAttribute("aria-label")) ?? "").replace(/^Open /, "");
}
/** Opens the live window and closes it again: leaving a changed window is when NORTH asks. */
async function openAndClose(page: Page) {
  await (await mid(page.locator(".win-hero-open"))).click();
  await page.getByTestId("window-sheet").waitFor();
  await page.keyboard.press("Escape");
  await page.getByTestId("window-sheet").waitFor({ state: "detached" });
}
const settle = (page: Page) => page.waitForTimeout(700);
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const noSideways = async (page: Page, phone: boolean) => { if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); };
const tall = async (l: Locator) => { expect((await l.boundingBox())!.height).toBeGreaterThanOrEqual(44); };
const upload = async (s: { uploads: Item[][] }, pred: (u: Item[]) => boolean) => {
  for (let i = 0; i < 100; i++) { const u = s.uploads.find(pred); if (u) return u; await new Promise((r) => setTimeout(r, 200)); }
  throw new Error(`no matching upload in ${JSON.stringify(s.uploads.map((u) => u.map((x) => [x.key, x.at])))}`);
};
const toSchedules = async (page: Page) => {
  await page.evaluate(() => { location.hash = "#/workspace"; });
  const c = page.getByTestId("email-schedules");
  await (await mid(c)).waitFor();
  return c;
};

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`Ask after a window change, and schedule emails (slice 86) · ${dev}`, () => {
    it("Scenario: After I change a window NORTH asks once, not after every change", async () => {
      const { page, errors, close } = await onDevice(phone);
      await toWindows(page);
      const title = await windowWithPlan(page);
      await expect(page.getByTestId("email-ask").count()).resolves.toBe(0);
      await openAndClose(page);
      const bar = page.getByTestId("email-ask");
      await bar.waitFor();
      await expect(bar.innerText()).resolves.toContain(`${title} updated. Email yourself a copy?`);
      await tall(bar.getByTestId("email-ask-now")); await tall(bar.getByTestId("email-ask-later")); await tall(bar.getByTestId("email-ask-close"));
      await noSideways(page, phone);
      await shot(page, `s86-ask-${dev}`);
      await bar.getByTestId("email-ask-close").click();
      // Five more changes within 2 minutes, leaving the window each time: no new ask.
      for (let k = 1; k <= 5; k++) { await addPlan(page, `Synthetic step ${k}`); await openAndClose(page); }
      await settle(page);
      await expect(page.getByTestId("email-ask").count()).resolves.toBe(0);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Now opens the email for that window", async () => {
      const { page, errors, close } = await onDevice(phone);
      await toWindows(page);
      await windowWithPlan(page);
      await openAndClose(page);
      await page.getByTestId("email-ask-now").click();
      const sh = page.getByTestId("email-sheet");
      await expect(sh.getByTestId("email-range-window").getAttribute("aria-pressed")).resolves.toBe("true");
      await expect(sh.getByTestId("email-summary").innerText()).resolves.toBe("Wed 3 Mar · 1 window · 1 plan");
      await expect(page.getByTestId("email-ask").count()).resolves.toBe(0);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: A Later email is listed and sent at its time with the latest plans", async () => {
      const { page, server, errors, close } = await onDevice(phone);
      await toWindows(page);
      const title = await windowWithPlan(page);
      await openAndClose(page);
      await page.getByTestId("email-ask-later").click();
      const sh = page.getByTestId("later-sheet");
      await expect(sh.getByTestId("later-hour").innerText()).resolves.toMatch(/In 1 hour\s*16:10/);
      await expect(sh.getByTestId("later-tonight").innerText()).resolves.toMatch(/Tonight\s*21:00/);
      await expect(sh.getByTestId("later-tomorrow").innerText()).resolves.toMatch(/Tomorrow\s*07:00/);
      await expect(sh.getByTestId("later-what-window").getAttribute("aria-pressed")).resolves.toBe("true");
      await sh.getByTestId("later-tomorrow").click();
      const go = sh.getByTestId("later-go");
      await expect(go.innerText()).resolves.toBe("Schedule for Tomorrow 07:00");
      await expect(go.isDisabled()).resolves.toBe(true);
      await sh.getByTestId("later-pass").fill(PASS);
      await tall(sh.getByTestId("later-tomorrow")); await tall(go);
      await noSideways(page, phone);
      await shot(page, `s86-later-${dev}`);
      await go.click();
      await expect(page.getByTestId("email-ask-done").innerText()).resolves.toBe("Scheduled for Tomorrow 07:00. Workspace → Scheduled emails lists it.");
      // The device hands the server one ready email for 07:00 tomorrow, with the locked restore file.
      const at = await page.evaluate(() => new Date("2027-03-04T07:00").getTime());
      const first = await upload(server, (u) => u.length === 1 && u[0]!.at === at);
      expect(first[0]!.key).toMatch(/^job:/);
      expect(first[0]!.subject).toBe("NORTH windows · Wed 3 Mar");
      expect(first[0]!.text).toContain(`15:00–16:00 ${title}`);
      expect(first[0]!.text).toContain("Synthetic draft");
      expect(first[0]!.file!.name).toBe("north-windows-2027-03-03.north");
      expect(JSON.parse(atob(first[0]!.file!.base64))).toMatchObject({ format: "north-archive" });
      expect(atob(first[0]!.file!.base64)).not.toContain("Synthetic draft");
      // A change after scheduling: the prepared email is replaced with the latest plans.
      await addPlan(page, "Synthetic call moved");
      const latest = await upload(server, (u) => u.length === 1 && u[0]!.text.includes("Synthetic call moved"));
      expect(latest[0]!.key).toBe(first[0]!.key);
      // Workspace → Scheduled emails lists it, ready on the server; Cancel stops it.
      const c = await toSchedules(page);
      const r = c.getByTestId("email-upcoming-row");
      await expect(r.count()).resolves.toBe(1);
      await expect(r.first().innerText()).resolves.toContain(`Tomorrow 07:00 · ${title}`);
      await expect(r.first().getAttribute("data-ready")).resolves.toBe("yes");
      await r.first().getByTestId("email-upcoming-change").click();
      await expect(page.getByTestId("later-sheet").locator("xpath=..").getByRole("heading").first().innerText()).resolves.toBe("Change this email");
      await page.keyboard.press("Escape");
      await shot(page, `s86-upcoming-${dev}`);
      await r.first().getByTestId("email-upcoming-cancel").click();
      await c.getByTestId("email-upcoming-none").waitFor();
      await upload(server, (u) => u.length === 0);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: A daily routine emails every day until cancelled", async () => {
      const { page, server, errors, close } = await onDevice(phone);
      await toWindows(page);
      const title = await windowWithPlan(page);
      const c = await toSchedules(page);
      await c.getByTestId("email-sched-pass").fill(PASS);
      await c.getByTestId("email-sched-pass-save").click();
      await c.getByTestId("email-routine-add").click();
      await expect(c.getByTestId("routine-every").inputValue()).resolves.toBe("day");
      await c.getByTestId("routine-time").fill("15:30");
      await c.getByTestId("routine-what-day").click();
      await tall(c.getByTestId("routine-save"));
      await c.getByTestId("routine-save").click();
      await expect(c.getByTestId("email-routine").innerText()).resolves.toContain("Every day 15:30 · That day's windows");
      // Every day at 15:30 for the next 6 days; today's has a window, so it is prepared.
      const rows = c.getByTestId("email-upcoming-row");
      await expect(rows.count()).resolves.toBe(6);
      await expect(rows.first().innerText()).resolves.toContain("Today 15:30 · Wed 3 Mar's windows");
      await expect(rows.nth(1).innerText()).resolves.toContain("no windows yet, so nothing is sent");
      const at = await page.evaluate(() => new Date("2027-03-03T15:30").getTime());
      const u = await upload(server, (x) => x.length === 1 && x[0]!.at === at);
      expect(u[0]!.key).toMatch(/^r:\w+:2027-03-03$/);
      expect(u[0]!.text).toContain(title);
      await noSideways(page, phone);
      await shot(page, `s86-routine-${dev}`);
      // Cancelling today's skips that day; removing the routine stops the rest.
      await rows.first().getByTestId("email-upcoming-cancel").click();
      await upload(server, (x) => x.length === 0);
      await expect(rows.count()).resolves.toBe(5);
      await c.getByTestId("email-routine-remove").click();
      await c.getByTestId("email-upcoming-none").waitFor();
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: A scheduled email NORTH could not send waits for me", async () => {
      const { page, server, errors, close } = await onDevice(phone);
      await toWindows(page);
      await windowWithPlan(page);
      const c = await toSchedules(page);
      await c.getByTestId("email-sched-pass").fill(PASS);
      await c.getByTestId("email-sched-pass-save").click();
      await c.getByTestId("email-routine-add").click();
      await c.getByTestId("routine-time").fill("15:30");
      await c.getByTestId("routine-save").click();
      const at = await page.evaluate(() => new Date("2027-03-03T15:30").getTime());
      const u = await upload(server, (x) => x.length === 1 && x[0]!.at === at);
      // At 15:30 sending failed on the server; NORTH opens again at 15:45.
      server.log.push({ key: u[0]!.key, at, ok: false, error: "No confirmed email address.", sentAt: at });
      await page.clock.fastForward("35:00");
      // The window changed 35 quiet minutes ago, so NORTH asks about it first; the waiting email shows next.
      const asked = page.getByTestId("email-ask-close");
      if (await asked.waitFor({ timeout: 3_000 }).then(() => true, () => false)) await asked.click();
      const bar = page.getByTestId("email-waiting");
      await bar.waitFor();
      await expect(bar.innerText()).resolves.toContain("1 scheduled email is waiting");
      await expect(bar.innerText()).resolves.toContain("Today 15:30, Wed 3 Mar's windows · No confirmed email address.");
      await tall(bar.getByTestId("email-waiting-send"));
      await noSideways(page, phone);
      await shot(page, `s86-waiting-${dev}`);
      await bar.getByTestId("email-waiting-send").click();
      const sh = page.getByTestId("email-sheet");
      await expect(sh.getByTestId("email-range-today").getAttribute("aria-pressed")).resolves.toBe("true");
      await page.keyboard.press("Escape");
      await settle(page);
      await expect(page.getByTestId("email-waiting").count()).resolves.toBe(0);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Don't ask again stops the bar, and the setting turns it back on", async () => {
      const { page, errors, close } = await onDevice(phone);
      await toWindows(page);
      await windowWithPlan(page);
      await openAndClose(page);
      await page.getByTestId("email-ask-later").click();
      await page.getByTestId("later-noask").click();
      await expect(page.getByTestId("email-ask-done").innerText()).resolves.toBe("NORTH won't ask after changes. Turn it back on in Workspace → Scheduled emails.");
      // Later changes, past 2 quiet minutes: no bar.
      await page.clock.fastForward("03:00");
      await addPlan(page, "Synthetic outline");
      await openAndClose(page);
      await page.clock.fastForward("02:30");
      await settle(page);
      await expect(page.getByTestId("email-ask").count()).resolves.toBe(0);
      // The setting turns it back on.
      const c = await toSchedules(page);
      const toggle = c.getByTestId("email-ask-toggle");
      await expect(toggle.isChecked()).resolves.toBe(false);
      await toggle.check();
      await toWindows(page);
      await page.clock.fastForward("03:00");
      await addPlan(page, "Synthetic review");
      await openAndClose(page);
      await page.getByTestId("email-ask").waitFor();
      expect(errors).toEqual([]);
      await close();
    });
  });
}
