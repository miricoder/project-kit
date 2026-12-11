import { afterAll, describe, expect, it } from "vitest";
import type { BrowserContext, Locator, Page, Route } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors } from "./helpers.ts";

afterAll(closeBrowser);
const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };
const KEY = "SYNT-HETI-CKEY-FORT-ESTS";

/** One stand-in for NORTH's Vercel server, shared by both devices (synthetic data only). */
const server = { rev: 0, value: null as null | { blob: string; at: string; device: string }, pushes: [] as string[] };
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
      server.rev++; server.value = { blob: b.blob, at: new Date().toISOString(), device: b.device }; server.pushes.push(b.blob);
      return reply(200, { ok: true, rev: server.rev });
    }
    if (path === "plan/proposals") return reply(200, { proposals: [] });
    return reply(200, { ok: true });
  });
}

async function device(opts: { phone: boolean; demo: boolean }): Promise<Page> {
  const ctx = await (await launch()).newContext(opts.phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 860 } });
  ctx.setDefaultTimeout(20_000);
  await route(ctx);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e))); (page as unknown as { errors: string[] }).errors = errors;
  await page.clock.setFixedTime(new Date("2027-03-03T10:20:00"));
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: opts.demo ? /explore with synthetic demo data/i : /start an empty workspace/i }).click();
  await page.getByTestId(opts.demo ? "hero-story" : "get-started").waitFor({ timeout: 30_000 });
  return page;
}
const go = async (page: Page, r: string) => { await page.evaluate((h) => { location.hash = h; }, `#/${r}`); };
async function signIn(page: Page) {
  await go(page, "workspace");
  const card = page.getByTestId("cloud-card");
  await (await mid(card.getByTestId("cloud-key"))).fill(KEY);
  await card.getByRole("button", { name: "Sign in" }).click();
  await card.getByTestId("cloud-sync").waitFor();
  return card;
}
async function windowTitles(page: Page) {
  await go(page, "plan");
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
  await page.getByTestId("view-windows").waitFor();
  return page.getByTestId("window-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-title")));
}

describe("Device sync", () => {
  it("Scenario: My laptop shows what I changed on my phone", async () => {
    // The phone has the data: today's windows built in Windows mode.
    const phone = await device({ phone: true, demo: true });
    await windowTitles(phone);
    await phone.getByRole("button", { name: "Build my day" }).click();
    await expect.poll(() => phone.getByTestId("window-row").count()).toBeGreaterThan(3);
    const phoneTitles = await windowTitles(phone);
    const card = await signIn(phone);
    await (await mid(card.getByTestId("sync-upload"))).click();
    await expect.poll(() => server.rev, { timeout: 15_000 }).toBe(1);
    expect(server.pushes[0]).toMatch(/^v1\./);
    expect(server.pushes[0]).not.toMatch(/Workout|Checking|Growth/);
    await expect.poll(() => card.getByTestId("sync-state").textContent()).toBe("On");

    // The laptop starts empty, signs in with the same NORTH key and takes the synced copy.
    const laptop = await device({ phone: false, demo: false });
    const lcard = await signIn(laptop);
    await expect.poll(() => lcard.getByTestId("cloud-sync").innerText()).toMatch(/synced copy exists from your (iPhone|Android|a browser)/);
    await lcard.getByTestId("sync-replace").click();
    await lcard.getByTestId("sync-state").waitFor();
    await expect.poll(() => windowTitles(laptop)).toEqual(phoneTitles);

    // A window added on the laptop reaches the phone.
    await laptop.getByRole("button", { name: "+ Add window" }).click();
    await laptop.getByTestId("window-sheet").getByLabel("What is this window for?").fill("Laptop deep work");
    await laptop.getByTestId("window-sheet").getByRole("button", { name: "Save", exact: true }).click();
    await expect.poll(() => server.rev, { timeout: 15_000 }).toBe(2);
    await go(phone, "workspace");
    await (await mid(phone.getByTestId("sync-now"))).click();
    await expect.poll(() => windowTitles(phone), { timeout: 15_000 }).toContain("Laptop deep work");
    expect(pageErrors(phone)).toEqual([]);
    expect(pageErrors(laptop)).toEqual([]);
    await phone.context().close(); await laptop.context().close();
  });
});
