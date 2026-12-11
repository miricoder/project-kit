import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page, Route } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors } from "./helpers.ts";

afterAll(closeBrowser);
const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };

/**
 * NORTH's Vercel server is stood in for by a fake behind page.route (synthetic data only): it starts
 * with Upstash connected and no keys, like the owner's project right after Step 2.
 */
function fakeServer(page: Page) {
  const s = { keys: false, key: "", calls: [] as Array<{ path: string; auth: string; body: unknown }>, proposals: [] as unknown[] };
  void page.route("**/n/**", async (route: Route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace(/^\/n\//, "");
    const auth = (req.headers().authorization ?? "").replace(/^Bearer /, "");
    const body = req.postData() ? JSON.parse(req.postData()!) : undefined;
    s.calls.push({ path, auth, body });
    const reply = (status: number, data: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });
    if (path === "status") return reply(200, { redis: true, qstash: true, keys: s.keys, vapidPublicKey: s.keys ? "B" + "A".repeat(86) : null });
    if (!s.keys) return reply(503, { error: "The NORTH keys are not in Vercel yet." });
    if (auth !== s.key) return reply(401, { error: "The NORTH key on this device does not match Vercel." });
    if (path === "plan/proposals") return reply(200, { proposals: s.proposals });
    if (path === "plan/dismiss") { s.proposals = s.proposals.filter((p) => (p as { id: string }).id !== (body as { id: string }).id); return reply(200, { ok: true }); }
    if (path === "push/test") return reply(200, { ok: true, sent: 1 });
    return reply(200, { ok: true });
  });
  return s;
}

async function phone() {
  const ctx = await (await launch()).newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  // Headless Chromium has no push service: stand in for permission and the push subscription.
  await ctx.addInitScript(() => {
    let perm: NotificationPermission = "default";
    Object.defineProperty(Notification, "permission", { get: () => perm });
    Notification.requestPermission = async () => (perm = "granted");
    const sub = { endpoint: "https://web.push.apple.com/QSynthetic", options: { applicationServerKey: null }, toJSON: () => ({ endpoint: "https://web.push.apple.com/QSynthetic", keys: { p256dh: "BSynthetic", auth: "synthetic" } }), unsubscribe: async () => true };
    let have: typeof sub | null = null;
    PushManager.prototype.getSubscription = async function () { return have as unknown as PushSubscription; };
    PushManager.prototype.subscribe = async function () { have = sub; return sub as unknown as PushSubscription; };
  });
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e))); (page as unknown as { errors: string[] }).errors = errors;
  await page.clock.setFixedTime(new Date("2027-03-03T18:20:00"));
  const server = fakeServer(page);
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  return { page, server, close: () => ctx.close() };
}

describe("Notifications & Claude", () => {
  it("Scenario: Set up notifications from NORTH and Claude on my phone", async () => {
    const { page, server, close } = await phone();
    await page.locator(".bottomnav").getByRole("link", { name: "Workspace" }).click();
    const card = page.getByTestId("cloud-card");
    await (await mid(card)).waitFor();
    await expect(card.getByTestId("cloud-checks").innerText()).resolves.toMatch(/✓ Upstash Redis connected[\s\S]*✓ Upstash QStash connected[\s\S]*○ NORTH keys added/);

    // Keys are made on the phone, shown with their Vercel names, and the NORTH key is kept on this device.
    // Before the keys are in Vercel, the locked features are still listed with what unlocks them.
    await expect(card.getByTestId("cloud-locked").innerText()).resolves.toMatch(/Sync between your devices[\s\S]*Create keys[\s\S]*Redeploy/);
    await (await mid(card.getByTestId("cloud-create"))).click();
    const pw = await card.getByTestId("key-NORTH_CONNECTOR_PASSWORD").innerText();
    expect(pw).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){4}$/);
    expect(await card.getByTestId("key-VAPID_PUBLIC_KEY").innerText()).toMatch(/^B[\w-]{86}$/);
    expect(await card.getByTestId("key-VAPID_PRIVATE_KEY").innerText()).toMatch(/^[\w-]{43}$/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    // The owner pastes them into Vercel and redeploys.
    server.keys = true; server.key = pw;
    await (await mid(card.getByRole("button", { name: /I redeployed/ }))).click();
    await expect.poll(() => card.getByTestId("cloud-state").textContent()).toBe("Ready");
    // Signed in but not syncing: NORTH offers sync in one tap, right away.
    const sheet = page.getByTestId("sync-sheet");
    await expect(sheet.innerText()).resolves.toMatch(/not synced to your other devices yet/);
    await sheet.getByTestId("sync-one-click").click();
    // Step 2 follows at once: a one-time code for the laptop, no scrolling.
    const step2 = page.getByTestId("sync-step2");
    await expect.poll(() => step2.getByTestId("pair-code").textContent()).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    await step2.getByRole("button", { name: "Later" }).click();
    await expect.poll(() => page.getByTestId("sync-chip").textContent()).toMatch(/Sync|Synced/);
    await expect(page.getByTestId("sync-chip").textContent()).resolves.not.toMatch(/sync off/);

    // Notifications from NORTH: the phone subscribes, then its reminders and plans go to the server.
    await (await mid(card.getByTestId("push-on"))).click();
    await card.getByTestId("push-state").waitFor();
    const sub = server.calls.find((c) => c.path === "push/subscribe")!;
    expect(sub).toMatchObject({ auth: pw, body: { subscription: { endpoint: "https://web.push.apple.com/QSynthetic" } } });
    await expect.poll(() => server.calls.some((c) => c.path === "push/nudges"), { timeout: 10_000 }).toBe(true);
    await expect.poll(() => server.calls.some((c) => c.path === "plan/sync"), { timeout: 10_000 }).toBe(true);
    const snap = JSON.stringify(server.calls.filter((c) => c.path === "plan/sync").at(-1)!.body);
    expect(snap).toContain("\"today\":\"2027-03-03\"");
    expect(snap).not.toMatch(/\$|amountMinor|transactions|accounts/);
    const nudges = server.calls.filter((c) => c.path === "push/nudges").at(-1)!.body as { nudges: Array<{ at: number; body: string }> };
    expect(nudges.nudges.every((n) => typeof n.at === "number" && !n.body.includes("$"))).toBe(true);
    await (await mid(card.getByTestId("push-test"))).click();
    await expect.poll(() => card.getByRole("status").textContent()).toMatch(/Sent from the server/);

    // Claude: the connector address and the skill file are right there.
    await expect(card.getByTestId("mcp-url").innerText()).resolves.toBe(`${new URL(baseURL()).origin}/mcp`);
    const skill = await page.request.get(baseURL() + "/north-time-coach.zip");
    expect(skill.ok()).toBe(true);
    expect((await skill.body()).subarray(0, 2).toString()).toBe("PK");

    // A proposal Claude sent waits in Plan → Windows; approving it plans the day and adds the plan.
    server.proposals = [{ id: "prop1", at: "2027-03-03T18:00:00Z", note: "Deep work early, when you score best.", plans: [{ text: "Book the physio", due: "2027-03-04", priority: "high" }],
      windows: [{ date: "2027-03-04", start: "06:00", end: "07:30", title: "Deep work", category: "growth", must: false, criteria: [{ text: "Draft chapter", target: 1 }] },
        { date: "2027-03-04", start: "09:00", end: "17:00", title: "Work 9–5", category: "work", must: true, criteria: [] }] }];
    await page.locator(".bottomnav").getByRole("link", { name: "Plan" }).click();
    await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
    const prop = page.getByTestId("proposal");
    await expect(prop.innerText()).resolves.toMatch(/Claude suggests[\s\S]*2 windows · 1 plan[\s\S]*Deep work early[\s\S]*Draft chapter \(1\)[\s\S]*Book the physio/i);
    await (await mid(prop.getByTestId("proposal-approve"))).click();
    await expect(page.getByTestId("proposal-msg").innerText()).resolves.toMatch(/Approved: 1 day\(s\) planned, 1 plan\(s\) added/);
    await expect(page.getByTestId("windows-date").innerText()).resolves.toMatch(/4/);
    const titles = await page.getByTestId("window-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-title")));
    expect(titles).toEqual(["Deep work", "Work 9–5"]);
    expect(server.calls.some((c) => c.path === "plan/dismiss" && (c.body as { id: string }).id === "prop1")).toBe(true);
    await expect(page.getByTestId("proposal").count()).resolves.toBe(0);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });
});
