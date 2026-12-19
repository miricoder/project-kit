import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { emailFileDoc, emailSelection, ENGINE_VERSION, type PlanItem, type TimeWindow } from "@north/domain";
import { createArchive } from "@north/storage";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

// SYNTHETIC data only: the windows file an email from slice 84 carries.
const at = "2027-03-03T08:00:00.000Z";
const PASS = "synthetic restore pw";
const win = (id: string, date: string, start: string, end: string, title: string): TimeWindow =>
  ({ id, date, start: `${date}T${start}`, end: `${date}T${end}`, title, category: "work", must: false, criteria: [], itemIds: [], alerts: [], createdAt: at, source: "owner" }) as TimeWindow;
const plan = (id: string, windowId: string, text: string, extra: Partial<PlanItem> = {}): PlanItem => ({ id, kind: "task", text, windowId, createdAt: at, status: "committed", ...extra });
const WINDOWS = [win("ew1", "2027-03-03", "16:00", "17:00", "Synthetic focus"), win("ew2", "2027-03-03", "18:00", "19:00", "Synthetic gym"), win("ew3", "2027-03-05", "10:00", "12:00", "Synthetic packing")];
const ITEMS = [plan("ep1", "ew1", "Write the synthetic checklist", { priority: "high", actions: [{ id: "ea1", text: "Book the airport ride", at }] }), plan("ep2", "ew1", "Call the synthetic bank"), plan("ep3", "ew2", "Leg day"), plan("ep4", "ew3", "Pack the bag")];
async function emailedFile() {
  const sel = emailSelection(WINDOWS, ITEMS, { range: "week", today: "2027-03-03" });
  return { name: "north-windows-2027-03-03.north", mimeType: "application/octet-stream", buffer: Buffer.from(await createArchive(emailFileDoc(sel) as never, PASS, { engineVersion: ENGINE_VERSION })) };
}

const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };
async function onDevice(phone: boolean, demo: boolean) {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.clock.install({ time: new Date("2027-03-03T15:10:00") });
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: demo ? /explore with synthetic demo data/i : /start an empty workspace/i }).click();
  await page.getByTestId(demo ? "hero-story" : "get-started").waitFor({ timeout: 30_000 });
  for (let i = 0; i < 3 && await page.getByRole("dialog").count(); i++) await page.keyboard.press("Escape");
  return { page, errors, close: () => ctx.close() };
}
const toWorkspace = async (page: Page) => { await page.evaluate(() => { location.hash = "#/workspace"; }); await page.getByTestId("restore-email").waitFor(); };
const windowTitles = async (page: Page) => {
  await page.evaluate(() => { location.hash = "#/plan"; });
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
  await page.getByTestId("view-windows").waitFor();
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
  return page.getByTestId("window-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-title")));
};
async function pick(page: Page, file: Awaited<ReturnType<typeof emailedFile>> | { name: string; mimeType: string; buffer: Buffer }, pass = PASS) {
  const card = page.getByTestId("restore-email");
  await (await mid(card.getByTestId("restore-pass"))).fill(pass);
  await card.getByTestId("restore-file").setInputFiles(file);
  return card;
}
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const noSideways = async (page: Page, phone: boolean) => { if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); };
const tall = async (l: Locator) => { expect((await l.boundingBox())!.height).toBeGreaterThanOrEqual(44); };

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`Restore windows from an email (slice 85) · ${dev}`, () => {
    it("Scenario: Restore every window and plan from an emailed file into an empty workspace", async () => {
      const { page, errors, close } = await onDevice(phone, false);
      // A new or wiped device: the start screen offers it.
      await (await mid(page.getByTestId("start-restore-email"))).click();
      await page.getByTestId("restore-email").waitFor();
      const card = await pick(page, await emailedFile());
      const pv = card.getByTestId("restore-preview");
      await expect(pv.getByTestId("restore-file-line").innerText()).resolves.toMatch(/^north-windows-2027-03-03\.north · sent \w{3} \d+ \w{3}, \d\d:\d\d · checked, not changed since$/);
      await expect([await pv.getByTestId("restore-count-windows").innerText(), await pv.getByTestId("restore-count-plans").innerText(), await pv.getByTestId("restore-count-here").innerText()]).toEqual(["3", "4", "0"]);
      await expect(pv.getByTestId("restore-row").allInnerTexts()).resolves.toEqual([expect.stringMatching(/Wed 3 Mar · Synthetic focus\s*Add/), expect.stringMatching(/Wed 3 Mar · Synthetic gym\s*Add/), expect.stringMatching(/Fri 5 Mar · Synthetic packing\s*Add/)]);
      await expect(pv.getByTestId("restore-replace").count()).resolves.toBe(0);
      await tall(pv.getByTestId("restore-add"));
      await noSideways(page, phone);
      await shot(page, `r85-preview-${dev}`);
      await pv.getByTestId("restore-add").click();
      await expect(card.getByTestId("restore-done").innerText()).resolves.toMatch(/^Back: 3 windows, 4 plans\.\s*Undo$/);
      await expect(windowTitles(page)).resolves.toEqual(expect.arrayContaining(["Synthetic focus", "Synthetic gym"]));
      const focus = page.getByTestId("window-row").filter({ has: page.locator(`[data-title="Synthetic focus"]`) }).or(page.locator(`[data-testid="window-row"][data-title="Synthetic focus"]`));
      await expect(focus.first().innerText()).resolves.toMatch(/Write the synthetic checklist[\s\S]*Call the synthetic bank/);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Restoring the same file twice adds nothing", async () => {
      const { page, close } = await onDevice(phone, false);
      await toWorkspace(page);
      const card = await pick(page, await emailedFile());
      await card.getByTestId("restore-add").click();
      await card.getByTestId("restore-done").waitFor();
      await pick(page, await emailedFile());
      const pv = card.getByTestId("restore-preview");
      await expect(pv.getByTestId("restore-count-here").innerText()).resolves.toBe("3");
      await expect(pv.getByTestId("restore-nothing").innerText()).resolves.toBe("Everything in this file is already here.");
      await expect(pv.getByTestId("restore-add").count()).resolves.toBe(0);
      await expect(windowTitles(page)).resolves.toEqual(["Synthetic focus", "Synthetic gym"]);
      await close();
    });

    it("Scenario: Replace with the emailed version, then Undo", async () => {
      const { page, close } = await onDevice(phone, false);
      await toWorkspace(page);
      const card = await pick(page, await emailedFile());
      await card.getByTestId("restore-add").click();
      // Undo takes an Add back.
      await card.getByTestId("restore-undo").click();
      await expect(card.getByTestId("restore-undone").innerText()).resolves.toBe("Undone. Your windows and plans are as they were.");
      await expect(windowTitles(page)).resolves.toEqual([]);
      await toWorkspace(page);
      await pick(page, await emailedFile());
      await card.getByTestId("restore-add").click();
      // Replace asks first and says what is lost.
      await pick(page, await emailedFile());
      await card.getByTestId("restore-replace").click();
      await expect(card.getByTestId("restore-confirm").innerText()).resolves.toMatch(/^3 windows and 4 plans go back to how they were when you sent the email \(.+\)\. Changes you made to them since are lost\. Nothing else changes, and Undo puts it back\./);
      await noSideways(page, phone);
      await shot(page, `r85-replace-${dev}`);
      await card.getByTestId("restore-replace-go").click();
      await expect(card.getByTestId("restore-done").innerText()).resolves.toMatch(/^Back as emailed: 3 windows put back, 0 windows and 0 plans added\./);
      await card.getByTestId("restore-undo").click();
      await card.getByTestId("restore-undone").waitFor();
      await expect(windowTitles(page)).resolves.toEqual(["Synthetic focus", "Synthetic gym"]);
      await close();
    });

    it("Scenario: A changed, foreign or newer file changes nothing and says why", async () => {
      const { page, close } = await onDevice(phone, false);
      await toWorkspace(page);
      const card = page.getByTestId("restore-email");
      await expect(card.getByTestId("restore-pick").isDisabled()).resolves.toBe(true);       // a password comes first
      await pick(page, await emailedFile(), "not the right password");
      await expect(card.getByTestId("restore-error").innerText()).resolves.toBe("Wrong password, or the file was changed after it was sent.");
      await pick(page, { name: "notes.north", mimeType: "application/octet-stream", buffer: Buffer.from('{"hello":"world"}') });
      await expect(card.getByTestId("restore-error").innerText()).resolves.toBe("This file is not an emailed NORTH windows file.");
      const f = await emailedFile();
      const newer = JSON.parse(f.buffer.toString()); newer.formatVersion = 2;
      await pick(page, { ...f, buffer: Buffer.from(JSON.stringify(newer)) });
      await expect(card.getByTestId("restore-error").innerText()).resolves.toBe("This file was made by a newer NORTH. Update NORTH, then try again.");
      await expect(card.getByTestId("restore-preview").count()).resolves.toBe(0);
      // The full-backup Restore refuses an emailed windows file instead of replacing the whole workspace.
      const priv = page.locator("section", { has: page.locator("#priv-h") });
      await (await mid(priv.getByLabel("Backup passphrase"))).fill(PASS);
      await priv.getByLabel("Replace current workspace").check();
      await priv.getByLabel("Restore from a .north file").setInputFiles(await emailedFile());
      const refused = priv.getByRole("alert").filter({ hasText: /^This is an emailed windows file/ });
      await refused.waitFor();
      await expect(refused.innerText()).resolves.toBe("This is an emailed windows file. Use Restore windows from an email above: it only adds windows and plans.");
      await expect(windowTitles(page)).resolves.toEqual([]);
      await close();
    });

    it("Scenario: Restore never touches Compass, Forecast or settings", async () => {
      const { page, errors, close } = await onDevice(phone, true);
      const compass = await page.getByTestId("hero-story").innerText();
      await toWorkspace(page);
      const card = await pick(page, await emailedFile());
      await card.getByTestId("restore-add").click();
      await card.getByTestId("restore-done").waitFor();
      await page.evaluate(() => { location.hash = "#/today"; });
      await expect(page.getByTestId("hero-story").innerText()).resolves.toBe(compass);
      await expect(windowTitles(page)).resolves.toEqual(expect.arrayContaining(["Synthetic focus", "Synthetic gym"]));
      expect(errors).toEqual([]);
      await close();
    });
  });
}
