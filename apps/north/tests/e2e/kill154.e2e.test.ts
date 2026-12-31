import { afterAll, describe, expect, it } from "vitest";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { BrowserContext, Locator, Page, Route } from "playwright";
import { unlockFile, unzipFiles } from "@north/storage";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;
const KEY = "SYNT-HETI-CKEY-FORT-ESTS";
const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };

/**
 * Slice 154 (PBI 59, FEAT-DS-001 PBI-3, PBI-4): Kill The Data. Export Markdown, CSV and HTML, each locked
 * with the owner's password; deliver them; only then wipe this device and the server copy. Also "Wipe this
 * source only" from a node, after a mini export. Synthetic demo only; NORTH's server is a stand-in.
 */
function fakeServer() {
  const s = { rev: 0, value: null as null | { blob: string; at: string; device: string }, erased: [] as string[], removedEmail: 0, failErase: false };
  const route = async (ctx: BrowserContext) => ctx.route("**/n/**", async (r: Route) => {
    const req = r.request();
    const u = new URL(req.url());
    const path = u.pathname.replace(/^\/n\//, "");
    const reply = (status: number, data: unknown) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });
    if (path === "status") return reply(200, { redis: true, qstash: true, keys: true, vapidPublicKey: "B" + "A".repeat(86) });
    if ((req.headers().authorization ?? "") !== `Bearer ${KEY}`) return reply(401, { error: "The NORTH key on this device does not match Vercel." });
    if (path === "sync/pull") return u.searchParams.get("rev") === String(s.rev) ? reply(200, { rev: s.rev, unchanged: true }) : reply(200, { rev: s.rev, blob: s.value?.blob ?? null, at: s.value?.at ?? null, device: s.value?.device ?? null });
    if (path === "sync/push") {
      const b = JSON.parse(req.postData()!) as { ifRev: number; blob: string; device: string };
      if (b.ifRev !== s.rev) return reply(409, { error: "conflict", rev: s.rev });
      s.rev++; s.value = { blob: b.blob, at: new Date().toISOString(), device: b.device };
      return reply(200, { ok: true, rev: s.rev });
    }
    if (path === "data/erase") {
      if (s.failErase) return reply(503, { error: "Redis is not reachable." });
      const { scope } = JSON.parse(req.postData()!) as { scope: string };
      s.erased.push(scope); s.rev = 0; s.value = null;
      return reply(200, { ok: true, erased: scope });
    }
    if (path === "email/remove") { s.removedEmail++; return reply(200, { ok: true }); }
    if (path === "email/status") return reply(200, { configured: true, address: null });
    if (path === "plan/proposals") return reply(200, { proposals: [] });
    return reply(200, { ok: true });
  });
  return { s, route };
}

async function start(phone: boolean, srv: ReturnType<typeof fakeServer>): Promise<{ page: Page; errors: string[]; close: () => Promise<void> }> {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, acceptDownloads: true } : { viewport: { width: 1280, height: 860 }, acceptDownloads: true });
  ctx.setDefaultTimeout(20_000);
  await srv.route(ctx);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.clock.setFixedTime(new Date("2027-03-03T10:20:00"));
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  const offer = page.getByTestId("sync-sheet");
  if (await offer.waitFor({ timeout: 4_000 }).then(() => true, () => false)) { await offer.getByRole("button", { name: "Not now" }).click(); await offer.waitFor({ state: "detached" }); }
  await page.evaluate(() => { location.hash = "#/settings"; });
  await page.getByTestId("data-graph").waitFor();
  // Link this device to the stand-in server.
  const card = page.getByTestId("cloud-card");
  await (await mid(card.getByText("Or sign in with the NORTH key"))).click();
  await card.getByTestId("cloud-key").fill(KEY);
  await card.getByRole("button", { name: "Sign in" }).click();
  await (await mid(card.getByTestId("sync-upload"))).click();
  await expect.poll(() => srv.s.rev).toBeGreaterThan(0);
  await expect.poll(() => page.getByTestId("dg-edge-server").innerText()).toMatch(/Synced/);
  return { page, errors, close: () => ctx.close() };
}
const isOff = (l: Locator) => l.isDisabled();
async function saveAs(page: Page, click: () => Promise<void>): Promise<{ name: string; text: Buffer }> {
  const [d] = await Promise.all([page.waitForEvent("download"), click()]);
  return { name: d.suggestedFilename(), text: await readFile((await d.path())!) };
}

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`Kill The Data (slice 154) · ${dev}`, () => {
    it("Scenario: I export everything, lock it with a password, save it, and only then wipe it all", async () => {
      const srv = fakeServer();
      const { page, errors, close } = await start(phone, srv);
      try {
        await (await mid(page.getByTestId("kill-open").first())).click();
        const d = page.getByTestId("kill-dialog");
        await d.waitFor();
        await expect(page.getByText("Export everything. Protect it. Then wipe it all.", { exact: false }).first().isVisible()).resolves.toBe(true);
        await expect(d.getByTestId("kd-steps").locator("li").count()).resolves.toBe(4);
        // Nothing can be wiped yet, and a weak password makes no files.
        await expect(isOff(d.getByTestId("kd-start"))).resolves.toBe(true);
        await expect(isOff(d.getByTestId("kd-type"))).resolves.toBe(true);
        await d.getByTestId("kd-locked").waitFor();
        await d.getByTestId("kd-password").fill("abc");
        await expect(d.getByTestId("kd-strength").innerText()).resolves.toMatch(/weak/i);
        await expect(isOff(d.getByTestId("kd-zip"))).resolves.toBe(true);
        // A strong one, made for me and shown once.
        await d.getByTestId("kd-generate").click();
        const shown = (await d.getByTestId("kd-shown").locator("code").innerText()).trim();
        expect(shown.length).toBeGreaterThan(16);
        await expect(d.getByTestId("kd-password").inputValue()).resolves.toBe(shown);
        await expect(isOff(d.getByTestId("kd-zip"))).resolves.toBe(false);
        // One file on its own, then all three in a zip.
        const md = await saveAs(page, () => d.getByTestId("kd-dl-md").click());
        expect(md.name).toMatch(/^north-data-\d{8}-\d{4}\.md\.html$/);
        const zip = await saveAs(page, async () => { await (await mid(d.getByTestId("kd-zip"))).click(); });
        expect(zip.name).toMatch(/^north-data-20270303-\d{4}\.zip$/);
        const files = unzipFiles(new Uint8Array(zip.text))!;
        expect(files.map((f) => f.name.replace(/^north-data-\d{8}-\d{4}/, "")).sort()).toEqual([".csv.html", ".html.html", ".md.html"]);
        for (const f of files) {
          // Locked: no plan name and no NORTH key in the file; the right password opens it, a wrong one does not.
          expect(f.content).not.toContain(KEY);
          expect(f.content).not.toMatch(/"planItems"/);
          expect((await unlockFile(f.content, "not the password")).ok).toBe(false);
          const open = await unlockFile(f.content, shown);
          expect(open.ok).toBe(true);
          if (open.ok) {
            expect(JSON.stringify(open.payload)).not.toContain(KEY);
            expect(Object.values(open.payload.counts).reduce((x, y) => x + y, 0)).toBeGreaterThan(5);
            expect(open.payload.file.content.length).toBeGreaterThan(100);
          }
        }
        // The locked file opens in any browser with the password.
        const viewer = await page.context().newPage();
        const local = join(tmpdir(), `kill154-${dev}-${md.name}`);
        await writeFile(local, md.text);
        await viewer.goto(pathToFileURL(local).href);
        await viewer.locator("#p").fill(shown);
        await viewer.locator("#f button, #f [type=submit]").first().click();
        await expect.poll(() => viewer.locator("#out").innerText().catch(() => ""), { timeout: 15_000 }).toMatch(/NORTH|workspace/i);
        await viewer.close();
        // Steps 1 and 2 done; step 3 waits for "I have the files".
        await expect(d.getByTestId("kd-step-1").getAttribute("class")).resolves.toContain("ok");
        await expect(d.getByTestId("kd-step-2").getAttribute("class")).resolves.toContain("ok");
        await expect(d.getByTestId("kd-step-3").getAttribute("class")).resolves.not.toContain("ok");
        await (await mid(d.getByTestId("kd-saved"))).check();
        await expect(d.getByTestId("kd-step-3").getAttribute("class")).resolves.toContain("ok");
        // Typed phrase, the NORTH passphrase and "I understand" are all needed.
        await d.getByTestId("kd-type").fill("kill");
        await d.getByTestId("kd-pass").fill(PASSPHRASE);
        await d.getByTestId("kd-ack").check();
        await expect(isOff(d.getByTestId("kd-start"))).resolves.toBe(true);
        await d.getByTestId("kd-type").fill("KILL");
        await d.getByTestId("kd-pass").fill("wrong passphrase");
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/kill154-${dev}.png`, fullPage: false });
        await (await mid(d.getByTestId("kd-start"))).click();
        await expect(d.getByTestId("kd-err").innerText()).resolves.toMatch(/not your NORTH passphrase/);
        expect(srv.s.erased).toEqual([]);
        // The server fails: nothing is deleted anywhere, and I can try again.
        srv.s.failErase = true;
        await d.getByTestId("kd-pass").fill(PASSPHRASE);
        await (await mid(d.getByTestId("kd-start"))).click();
        await expect(d.getByTestId("kd-err").innerText()).resolves.toMatch(/was not wiped.*Nothing was deleted/);
        await expect(page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("north.")).length)).resolves.toBeGreaterThan(0);
        // It works: the server copy, then this device; NORTH starts from the beginning.
        srv.s.failErase = false;
        await (await mid(d.getByTestId("kd-start"))).click();
        await page.getByLabel("Repeat passphrase").waitFor({ timeout: 30_000 });
        expect(srv.s.erased).toEqual(["all"]);
        expect(srv.s.removedEmail).toBe(1);
        // Only one thing is left: the activity log's single line that the wipe happened (no data in it).
        await expect(page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("north.") && k !== "north.theme"))).resolves.toEqual(["north.data.audit"]);
        await expect(page.evaluate(() => (JSON.parse(localStorage.getItem("north.data.audit")!) as Array<{ action: string }>).map((x) => x.action))).resolves.toEqual(["Wiped all data"]);
        await expect(page.evaluate(async () => (await indexedDB.databases()).filter((x) => /north/i.test(x.name ?? "")).length)).resolves.toBe(0);
        expect(errors).toEqual([]);
      } finally { await close(); }
    });
  });
}

describe("Kill The Data (slice 154) · wipe one source", () => {
  it("Scenario: I wipe only the server copy from its node, after a mini export; this device keeps its data", async () => {
    const srv = fakeServer();
    const { page, errors, close } = await start(true, srv);
    try {
      await (await mid(page.getByTestId("dg-node-server"))).click();
      await (await mid(page.getByTestId("dg-wipe-server"))).click();
      const m = page.getByTestId("mini-export");
      await m.waitFor();
      await expect(isOff(page.getByTestId("ws-go"))).resolves.toBe(true);
      await m.getByTestId("kd-generate").click();
      const shown = (await m.getByTestId("kd-shown").locator("code").innerText()).trim();
      const zip = await saveAs(page, () => m.getByTestId("kd-zip").click());
      expect(zip.name).toMatch(/^north-data-\d{8}-\d{4}\.zip$/);
      expect((await unlockFile(unzipFiles(new Uint8Array(zip.text))![0]!.content, shown)).ok).toBe(true);
      await page.getByTestId("ws-saved").check();
      await page.getByTestId("ws-type").fill("WIPE");
      await page.getByTestId("ws-go").click();
      await expect.poll(() => srv.s.erased).toEqual(["sync"]);
      await expect.poll(() => page.getByTestId("dg-edge-server").innerText()).toMatch(/Not connected/);
      await expect(page.getByTestId("dg-msg").innerText()).resolves.toMatch(/server copy was wiped/);
      // This device still has everything.
      await page.evaluate(() => { location.hash = "#/today"; });
      await page.getByTestId("view-windows").or(page.getByTestId("view-today")).first().waitFor();
      await page.evaluate(() => { location.hash = "#/settings"; });
      await (await mid(page.getByTestId("dg-audit"))).click();
      await expect(page.getByTestId("dg-audit").innerText()).resolves.toMatch(/Wiped the server copy only/);
      expect(errors).toEqual([]);
    } finally { await close(); }
  });
});
