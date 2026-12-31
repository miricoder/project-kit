import { afterAll, describe, expect, it } from "vitest";
import type { BrowserContext, Locator, Page, Route } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;
const KEY = "SYNT-HETI-CKEY-FORT-ESTS";
const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };

/**
 * Slice 153 (PBI 58, FEAT-DS-001 PBI-1, PBI-2, PBI-6): Data storage as a graph in Settings. Every place
 * the data lives is a node with a link state; tapping one opens its panel with a summary and its actions;
 * every action goes into the data activity log. Synthetic demo only; NORTH's server is a stand-in.
 */
const server = { rev: 0, value: null as null | { blob: string; at: string; device: string } };
async function route(ctx: BrowserContext) {
  await ctx.route("**/n/**", async (r: Route) => {
    const req = r.request();
    const u = new URL(req.url());
    const path = u.pathname.replace(/^\/n\//, "");
    const reply = (status: number, data: unknown) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });
    if (path === "status") return reply(200, { redis: true, qstash: true, keys: true, vapidPublicKey: "B" + "A".repeat(86) });
    if ((req.headers().authorization ?? "") !== `Bearer ${KEY}`) return reply(401, { error: "The NORTH key on this device does not match Vercel." });
    if (path === "sync/pull") return u.searchParams.get("rev") === String(server.rev) ? reply(200, { rev: server.rev, unchanged: true }) : reply(200, { rev: server.rev, blob: server.value?.blob ?? null, at: server.value?.at ?? null, device: server.value?.device ?? null });
    if (path === "sync/push") {
      const b = JSON.parse(req.postData()!) as { ifRev: number; blob: string; device: string };
      if (b.ifRev !== server.rev) return reply(409, { error: "conflict", rev: server.rev });
      server.rev++; server.value = { blob: b.blob, at: new Date().toISOString(), device: b.device };
      return reply(200, { ok: true, rev: server.rev });
    }
    if (path === "plan/proposals") return reply(200, { proposals: [] });
    return reply(200, { ok: true });
  });
}

async function start(phone: boolean, mock: boolean): Promise<{ page: Page; errors: string[]; close: () => Promise<void> }> {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, acceptDownloads: true } : { viewport: { width: 1280, height: 860 }, acceptDownloads: true });
  ctx.setDefaultTimeout(20_000);
  if (mock) await route(ctx);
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
  return { page, errors, close: () => ctx.close() };
}
const state = (page: Page, id: string) => page.getByTestId(`dg-edge-${id}`).innerText();

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`Data storage graph (slice 153) · ${dev}`, () => {
    it("Scenario: I see every place my data lives and open each one", async () => {
      const { page, errors, close } = await start(phone, false);
      try {
        const g = page.getByTestId("data-graph");
        for (const id of ["device", "server", "other", "backup", "shared"]) expect(await g.getByTestId(`dg-node-${id}`).count(), id).toBe(1);
        await expect(g.getByTestId("dg-node-server").innerText()).resolves.toMatch(/Not set up/);
        expect(await state(page, "server")).toBe("Not connected");
        expect(await state(page, "device")).toMatch(/Synced/);
        await expect(g.getByTestId("dg-node-shared").getAttribute("class")).resolves.toMatch(/\boff\b/);
        expect(await g.getByTestId("dg-sources").innerText()).toBe("1");
        // The jump strip lists Data storage first.
        await expect(page.getByRole("navigation", { name: "Settings sections" }).getByRole("button").first().innerText()).resolves.toBe("Data storage");
        if (SHOTS) await g.screenshot({ path: `${SHOTS}/s153-graph-${dev}.png` });

        // This device: a summary and its actions.
        await (await mid(g.getByTestId("dg-node-device"))).click();
        const panel = page.getByTestId("dg-panel");
        await expect(panel.getByTestId("dg-summary").innerText()).resolves.toMatch(/Records\s+\d+[\s\S]*Schema version\s+1/);
        if (phone) {
          // On a phone the panel is a bottom sheet above the tab bar, inside the screen.
          const box = (await panel.boundingBox())!;
          expect(box.y + box.height).toBeLessThanOrEqual(844 - 76);
          expect(box.x).toBeGreaterThanOrEqual(0);
        }
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/s153-device-${dev}.png` });

        // The server is not set up: the panel says how to connect it.
        await (await mid(g.getByTestId("dg-node-server"))).click();
        await expect(panel.getByTestId("dg-state").innerText()).resolves.toMatch(/Not connected/);
        expect(await panel.getByTestId("dg-connect").innerText()).toBe("Set up your server");

        // Shared workspace stays greyed out.
        await (await mid(g.getByTestId("dg-node-shared"))).click();
        await expect(panel.getByTestId("dg-shared-note").innerText()).resolves.toBe("Nothing to do here yet.");

        // Backup: no backup yet; the action leads to the backup box; saving one updates the node and the log.
        await (await mid(g.getByTestId("dg-node-backup"))).click();
        await expect(panel.getByTestId("dg-summary").innerText()).resolves.toMatch(/Saved\s+Never/);
        await panel.getByTestId("dg-backup").click();
        await expect.poll(() => page.locator("#backup-box").evaluate((e) => { const r = e.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; })).toBe(true);
        await page.keyboard.press("Escape");
        await expect.poll(() => page.getByTestId("dg-panel").count()).toBe(0);
        const box = page.locator("#backup-box");
        await box.getByLabel("Backup passphrase").fill("synthetic backup words");
        const dl = page.waitForEvent("download");
        await (await mid(box.getByRole("button", { name: "Download encrypted backup" }))).click();
        expect((await dl).suggestedFilename()).toMatch(/^north-backup-.*\.north$/);
        await expect.poll(() => g.getByTestId("dg-node-backup").innerText()).toMatch(/Saved just now/);
        expect(await state(page, "backup")).toMatch(/Synced/);

        // The current workspace lists every source; picking one from the list opens it.
        await (await mid(g.getByTestId("dg-center"))).click();
        await expect(panel.getByTestId("dg-sources-list").locator("li").count()).resolves.toBe(5);
        await panel.getByTestId("dg-sources-list").getByRole("button", { name: /Backup/ }).click();
        await expect(panel.locator("h3").innerText()).resolves.toBe("Backup");
        await panel.getByTestId("dg-close").click();

        // Zoom in and out; Fit is only on when zoomed.
        const fit = g.getByRole("button", { name: "Fit the graph" });
        expect(await fit.isDisabled()).toBe(true);
        await g.getByRole("button", { name: "Zoom in" }).click();
        expect(await fit.isDisabled()).toBe(false);
        await fit.click();
        expect(await fit.isDisabled()).toBe(true);

        // The activity log has what was done here.
        const log = g.getByTestId("dg-audit");
        await log.locator("summary").click();
        await expect(log.innerText()).resolves.toMatch(/Show all 6/);
        await log.getByRole("button", { name: "Show all 6" }).click();
        await expect(log.innerText()).resolves.toMatch(/Saved an encrypted backup[\s\S]*Opened This device/);
        if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
        expect(errors).toEqual([]);
      } finally { await close(); }
    }, 180_000);
  });
}

describe("Data storage graph (slice 153) · linked to the server", () => {
  it("Scenario: I sync now, see my other device and disconnect, from the graph", async () => {
    const { page, errors, close } = await start(true, true);
    try {
      const card = page.getByTestId("cloud-card");
      await (await mid(card.getByText("Or sign in with the NORTH key"))).click();
      await card.getByTestId("cloud-key").fill(KEY);
      await card.getByRole("button", { name: "Sign in" }).click();
      await (await mid(card.getByTestId("sync-upload"))).click();
      await expect.poll(() => server.rev).toBeGreaterThan(0);
      const g = page.getByTestId("data-graph");
      await expect.poll(() => state(page, "server")).toMatch(/Synced/);
      // A change made on the laptop shows the laptop as another device.
      server.value = { ...server.value!, device: "Mac" }; server.rev++;
      await (await mid(g.getByTestId("dg-node-server"))).click();
      const panel = page.getByTestId("dg-panel");
      await panel.getByTestId("dg-sync").click();
      await expect(panel.getByTestId("dg-msg").innerText()).resolves.toMatch(/Synced/);
      await expect.poll(() => g.getByTestId("dg-node-other").innerText()).toMatch(/Mac/);
      expect(await state(page, "other")).toMatch(/Synced/);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/s153-linked-phone.png` });
      // Disconnect keeps both copies and turns the link off.
      await panel.getByTestId("dg-disconnect").click();
      await page.getByTestId("dg-disconnect-yes").click();
      await expect(panel.getByTestId("dg-msg").innerText()).resolves.toMatch(/Nothing was deleted on your server/);
      await expect.poll(() => state(page, "server")).toBe("Not connected");
      await expect(g.getByTestId("dg-node-server").innerText()).resolves.toMatch(/Not linked/);
      expect(server.value).not.toBeNull();
      await panel.getByTestId("dg-close").click();
      const log = g.getByTestId("dg-audit");
      await log.locator("summary").click();
      await expect(log.innerText()).resolves.toMatch(/Disconnected this device from the server[\s\S]*Synced now/);
      expect(errors).toEqual([]);
    } finally { await close(); }
  }, 180_000);
});
