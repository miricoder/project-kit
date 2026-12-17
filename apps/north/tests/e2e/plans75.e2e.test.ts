import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

/**
 * A stand-in for the on-phone model (the real one is a 1 GB download that needs a phone GPU). It answers the
 * way a small model might: chatty text around the JSON, and one suggestion that names a window that does not exist.
 */
const FAKE = `globalThis.__northTestEngine = {
  calls: 0,
  async generate(m) {
    this.calls++;
    const u = m[1].content;
    if (u.includes("Put each cost")) {
      const id = (u.match(/- id (\\S+):/) || [])[1];
      const rows = [...u.matchAll(/^(\\d+)\\. \\S+ · ([^·]+) ·/gm)].map((x) => ({ i: +x[1], window: /hotel|amzn/i.test(x[2]) ? id : "made-up", kind: /hotel/i.test(x[2]) ? "stay" : "other" }));
      return "Here you go: " + JSON.stringify({ rows });
    }
    return JSON.stringify({ costs: [{ kind: "flights", what: "Return flight BER-GLA", amount: 420, day: "2027-03-10", source: "https://www.easyjet.com/en/" }, { kind: "stay", what: "Hotel near SEC", amount: 900, day: "all", source: "https://www.booking.com/x" }] });
  },
  async unload() {}
};`;

const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };

/** Phone- or desktop-sized demo workspace on Plan → Windows at Wednesday 3 March 2027, 15:10. */
async function onDevice(phone: boolean) {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.clock.install({ time: new Date("2027-03-03T15:10:00") });
  await page.addInitScript(FAKE);
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  await (phone ? page.locator(".bottomnav").getByRole("link", { name: "Plan" }) : page.getByRole("link", { name: "Plan", exact: true }).first()).click();
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
  await page.getByTestId("view-windows").waitFor();
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
  return { page, errors, close: () => ctx.close() };
}
const top = (page: Page) => page.evaluate(() => window.scrollTo(0, 0));
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

/** Plan → Windows → New window → 2027 · March → the 10th → 6 days, with a name, where and a budget (slice 67 flow, from Plan ahead). */
async function makeWindow(page: Page) {
  await top(page);
  await page.getByTestId("plan-ahead-open").click(); await page.getByTestId("ahead-calendar").click();
  const nw = page.getByTestId("new-window");
  await nw.getByTestId("nw-month").filter({ hasText: "March" }).click();
  await nw.getByTestId("nw-day").filter({ hasText: /^10$/ }).click();
  await nw.getByTestId("nw-next").click();
  await nw.getByTestId("nw-count").fill("6");
  await expect(nw.getByTestId("nw-sum").innerText()).resolves.toMatch(/Wed, Mar 10 → Mon, Mar 15\s*6 days/);
  await nw.getByTestId("nw-name").fill("Hyrox Glasgow");
  await nw.getByTestId("nw-where").fill("Glasgow, United Kingdom");
  await nw.getByTestId("nw-budget").check();
  await (await mid(nw.getByTestId("nw-create"))).click();
  const wp = page.getByTestId("window-page");
  await wp.waitFor();
  return wp;
}
const addOn = async (wp: Locator, dayIso: string, what: "task" | "cost", text: string, amount?: string, kind?: string) => {
  const d = dayIso ? wp.locator(`[data-day="${dayIso}"]`) : wp.getByTestId("window-whole");
  await (await mid(d.getByTestId(what === "task" ? "day-add-task" : "day-add-cost"))).click();
  await d.getByTestId(what === "task" ? "day-task-text" : "day-cost-text").fill(text);
  if (amount) await d.getByTestId("day-cost-amount").fill(amount);
  if (kind) await d.getByTestId("day-cost-kind").selectOption(kind);
  await d.getByTestId("day-add-save").click();
  return d;
};


const file = (name: string, text: string) => ({ name, mimeType: "text/csv", buffer: Buffer.from(text) });
const nav = async (page: Page, phone: boolean, name: string) => (phone ? page.locator(".bottomnav").getByRole("link", { name }) : page.getByRole("link", { name, exact: true }).first()).click();
const chip = (page: Page) => page.getByTestId("assistant-chip").evaluate((e) => e.textContent);
const calls = (page: Page) => page.evaluate(() => (globalThis as unknown as { __northTestEngine: { calls: number } }).__northTestEngine.calls);
const BANK = "Date,Description,Amount\n12/03/2027,TESCO GLASGOW,-18.40\n20/02/2027,AMZN Mktp,-35\n21/02/2027,Hotel Glasgow deposit,-120\n";

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`On-phone assistant (slice 75) · ${dev}`, () => {
    it("Scenario: The assistant asks first and turns off when idle", async () => {
      const { page, errors, close } = await onDevice(phone);
      const wp = await makeWindow(page);
      await wp.getByTestId("wp-tab-budget").click();
      await wp.getByTestId("budget-upload").click();
      const up = page.getByTestId("upload-costs");
      await up.getByTestId("costs-file").setInputFiles(file("bank.csv", BANK));
      await up.getByTestId("costs-assistant").click();
      const ask = page.getByTestId("assistant-ask");
      await expect(ask.innerText()).resolves.toMatch(/Sort 2 costs into windows and kinds\?[\s\S]*no internet use[\s\S]*Qwen2\.5 0\.5B Instruct, about 0\.9 GB[\s\S]*turns off after 10 idle minutes/);
      await shot(page, `p75-ask-${dev}`);
      await ask.getByTestId("assistant-no").click();
      await expect.poll(() => page.getByTestId("assistant-ask").count()).toBe(0);
      expect(await calls(page)).toBe(0);
      expect(await chip(page)).toBe("📱 AI assistant off");
      await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
      await expect.poll(() => page.getByTestId("window-page").count()).toBe(0);
      await nav(page, phone, "Workspace");
      const card = page.getByTestId("assistant-card");
      await expect(card.innerText()).resolves.toMatch(/Apache-2\.0[\s\S]*Off/);
      await card.getByTestId("assistant-on").click();
      await expect(card.getByTestId("assistant-state").innerText()).resolves.toBe("On · offline on this phone");
      expect(await chip(page)).toBe("📱 AI assistant on");
      await card.getByTestId("ask-upload").uncheck();
      await shot(page, `p75-card-${dev}`);
      await page.clock.fastForward(10 * 60_000 + 1000);
      await expect.poll(() => chip(page)).toBe("📱 AI assistant off");
      await expect(card.getByTestId("assistant-state").innerText()).resolves.toBe("Off · Turned off after 10 idle minutes.");
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Turn the assistant on and off from the status bar", async () => {
      const { page, errors, close } = await onDevice(phone);
      await nav(page, phone, "Compass");
      const c = page.getByTestId("assistant-chip");
      await expect(c.innerText()).resolves.toBe("📱 AI assistant off");
      await c.click();
      const ask = page.getByTestId("assistant-ask");
      await expect(ask.innerText()).resolves.toMatch(/Turn on the on-phone assistant now\?[\s\S]*about 0\.9 GB/);
      await ask.getByTestId("assistant-no").click();
      await expect(c.innerText()).resolves.toBe("📱 AI assistant off");
      expect(await calls(page)).toBe(0);
      await c.click();
      await page.getByTestId("assistant-yes").click();
      await expect.poll(() => c.innerText()).toBe("📱 AI assistant on");
      expect(await c.getAttribute("aria-pressed")).toBe("true");
      await shot(page, `p75-chip-${dev}`);
      await c.click();
      await expect.poll(() => c.innerText()).toBe("📱 AI assistant off");
      expect(await c.boundingBox().then((b) => b!.height)).toBeGreaterThanOrEqual(44);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Sort uploaded costs with the on-phone assistant", async () => {
      const { page, errors, close } = await onDevice(phone);
      const wp = await makeWindow(page);
      await wp.getByTestId("wp-tab-budget").click();
      await wp.getByTestId("budget-upload").click();
      const up = page.getByTestId("upload-costs");
      await up.getByTestId("costs-file").setInputFiles(file("bank.csv", BANK));
      await expect(up.getByTestId("costs-sum").innerText()).resolves.toBe("3 costs · 1 with a window · 2 need a window");
      await up.getByTestId("costs-assistant").click();
      await page.getByTestId("assistant-yes").click();
      await expect(up.getByTestId("costs-assistant-msg").innerText()).resolves.toBe("2 suggestions from the on-phone assistant, marked ✨. Check them before adding.");
      await expect(up.getByLabel("Window for Hotel Glasgow deposit").locator("option:checked").innerText()).resolves.toBe("Hyrox Glasgow");
      await expect(up.getByLabel("Kind for Hotel Glasgow deposit").inputValue()).resolves.toBe("stay");
      await expect(up.getByTestId("cost-row-suggested").count()).resolves.toBe(2);
      await expect(up.getByTestId("costs-assistant").count()).resolves.toBe(0);
      // The assistant named a window that does not exist for Tesco: ignored, Tesco keeps its own window.
      await expect(up.getByLabel("Window for TESCO GLASGOW").locator("option:checked").innerText()).resolves.toBe("Hyrox Glasgow");
      await up.getByLabel("Window for AMZN Mktp").selectOption("");
      await shot(page, `p75-sort-${dev}`);
      await up.getByTestId("costs-add").click();
      await expect.poll(() => page.getByTestId("upload-costs").count()).toBe(0);
      const bt = page.getByTestId("budget-tab");
      await expect(bt.locator('[data-kind="stay"]').innerText()).resolves.toMatch(/Stay\s+\$0\s+\$120/);
      // Budget checks, computed by NORTH: spent with nothing planned.
      await expect(bt.getByTestId("budget-checks").innerText()).resolves.toMatch(/computed by NORTH[\s\S]*Stay: spent \$120 with nothing planned\./);
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Read a free-form reply with the on-phone assistant", async () => {
      const { page, errors, close } = await onDevice(phone);
      const wp = await makeWindow(page);
      await wp.getByTestId("wp-tab-budget").click();
      await wp.getByTestId("budget-claude").click();
      const ac = page.getByTestId("ask-claude");
      await ac.getByTestId("claude-reply").fill("Flights from Berlin are about $420 return on easyJet, and a hotel near the SEC is around $900 for 5 nights on Booking.");
      await ac.getByTestId("claude-read").click();
      await ac.getByTestId("claude-assistant").click();
      await page.getByTestId("assistant-yes").click();
      await expect(ac.getByTestId("claude-assistant-msg").innerText()).resolves.toBe("Read by the on-phone assistant: 2 prices. Check them before using.");
      await expect(ac.getByTestId("claude-line").count()).resolves.toBe(2);
      await shot(page, `p75-reply-${dev}`);
      await ac.getByTestId("claude-use").click();
      await expect.poll(() => page.getByTestId("ask-claude").count()).toBe(0);
      await expect(wp.getByTestId("budget-tab").innerText()).resolves.toContain("2 estimates in yellow until you approve.");
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Budget checks are computed by NORTH", async () => {
      const { page, errors, close } = await onDevice(phone);
      const wp = await makeWindow(page);
      await addOn(wp, "", "cost", "Hotel", "900", "stay");
      await addOn(wp, "", "cost", "Hotel", "900", "stay");
      await wp.getByTestId("wp-tab-budget").click();
      await expect(wp.getByTestId("budget-check").allInnerTexts()).resolves.toEqual(["“Hotel” $900 is listed twice."]);
      expect(await calls(page)).toBe(0);
      await shot(page, `p75-checks-${dev}`);
      expect(errors).toEqual([]);
      await close();
    });
  });
}
