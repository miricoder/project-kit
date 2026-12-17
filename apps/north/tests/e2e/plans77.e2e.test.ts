import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);


const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };

/** Phone- or desktop-sized demo workspace on Plan → Windows at Wednesday 3 March 2027, 15:10. */
async function onDevice(phone: boolean) {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.clock.install({ time: new Date("2027-03-03T15:10:00") });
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
const addPlan = async (page: Page, text: string) => {
  const f = page.getByRole("form", { name: "Add a plan" });
  await (await mid(f.getByLabel("New plan"))).fill(text);
  await f.getByRole("button", { name: "Add", exact: true }).click();
};
/** A window from 15:00 to 16:00 with one plan: "Team meeting". */
async function meetingWindow(page: Page) {
  await page.getByTestId("start-window").click();
  const st = page.getByTestId("start-sheet");
  await st.getByTestId("start-time").fill("15:00");
  await st.getByRole("button", { name: "1 h", exact: true }).click();
  await st.getByTestId("start-go").click();
  await addPlan(page, "Team meeting");
  await top(page);
  return page.getByTestId("window-row").filter({ has: page.locator(".win-plan-main", { hasText: "Team meeting" }) });
}
const openPlan = async (page: Page) => (await mid(page.getByTestId("win-plan").locator(".win-plan-main", { hasText: "Team meeting" }))).click();

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`Action items (slice 77) · ${dev}`, () => {
    it("Scenario: Add action items to a plan and see them while doing it", async () => {
      const { page, errors, close } = await onDevice(phone);
      await meetingWindow(page);
      await openPlan(page);
      const sh = page.getByTestId("sheet-actions");
      await sh.getByTestId("action-add-text").fill("Raise the budget\nAsk about May dates");
      await sh.getByTestId("action-add").click();
      await expect(sh.getByTestId("action-item").allInnerTexts()).resolves.toEqual(["Raise the budget\n✕", "Ask about May dates\n✕"]);
      await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
      // Do now shows what to bring up.
      const focus = page.getByTestId("focus-actions");
      await expect(focus.innerText()).resolves.toMatch(/Raise the budget\s+Ask about May dates\s+📝 2 of 2 open · add/);
      // The plan row has a quick view.
      const chip = page.getByTestId("row-actions");
      await expect(chip.innerText()).resolves.toBe("📝 2");
      await (await mid(chip)).click();
      const q = page.getByTestId("actions-quick");
      await expect(q.getByTestId("actions-sum").innerText()).resolves.toBe("Plan · 2 of 2 action items open");
      await q.getByRole("checkbox", { name: "Raise the budget done" }).check();
      await q.getByTestId("action-add-text").fill("Agree the next date");
      await q.getByTestId("action-add-text").press("Enter");
      await expect(q.getByTestId("actions-sum").innerText()).resolves.toBe("Plan · 2 of 3 action items open");
      await shot(page, `p77-quick-${dev}`);
      await page.keyboard.press("Escape");
      await expect(focus.innerText()).resolves.toMatch(/^Ask about May dates\s+Agree the next date\s+📝 2 of 3 open · add$/);
      await expect(chip.innerText()).resolves.toBe("📝 2");
      await shot(page, `p77-focus-${dev}`);
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Turn notes into action items", async () => {
      const { page, errors, close } = await onDevice(phone);
      await meetingWindow(page);
      await openPlan(page);
      const dlg = page.getByRole("dialog");
      await dlg.getByLabel("Notes").fill("- Bring laptop\n[x] Book the room\n\n2. Agenda for Q2");
      await dlg.getByTestId("notes-to-actions").click();
      await expect(dlg.getByLabel("Notes").inputValue()).resolves.toBe("");
      await expect(dlg.getByTestId("sheet-actions").getByTestId("action-item").count()).resolves.toBe(3);
      expect(await dlg.getByRole("checkbox", { name: "Book the room done" }).isChecked()).toBe(true);
      // Tap an item to edit it.
      await dlg.getByRole("button", { name: "Edit Agenda for Q2" }).click();
      await dlg.getByTestId("action-edit").fill("Agenda for Q2 and Q3");
      await dlg.getByTestId("action-edit").press("Enter");
      await shot(page, `p77-sheet-${dev}`);
      await dlg.getByRole("button", { name: "Save", exact: true }).click();
      await (await mid(page.getByTestId("row-actions"))).click();
      await expect(page.getByTestId("actions-quick").getByTestId("action-item").allInnerTexts()).resolves.toEqual(["Bring laptop\n✕", "Book the room\n✕", "Agenda for Q2 and Q3\n✕"]);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Action items on a window ahead", async () => {
      const { page, errors, close } = await onDevice(phone);
      const wp = await makeWindow(page);
      await wp.getByTestId("wp-actions").click();
      const q = page.getByTestId("actions-quick");
      await q.getByTestId("action-add-text").fill("Pack race kit\nPrint the tickets");
      await q.getByTestId("action-add").click();
      await expect(q.getByTestId("actions-sum").innerText()).resolves.toBe("Window · 2 of 2 action items open");
      await shot(page, `p77-ahead-${dev}`);
      await page.locator("dialog").filter({ has: q }).last().locator("header").getByRole("button", { name: "Close" }).click();
      await expect.poll(() => page.getByTestId("actions-quick").count()).toBe(0);
      await expect(wp.getByTestId("wp-actions").innerText()).resolves.toBe("📝 2/2 action items open");
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Action items on a window", async () => {
      const { page, errors, close } = await onDevice(phone);
      const row = await meetingWindow(page);
      const chip = row.getByTestId("win-actions");
      await expect(chip.innerText()).resolves.toBe("📝 Actions");
      await (await mid(chip)).click();
      const q = page.getByTestId("actions-quick");
      await expect(q.getByTestId("actions-sum").innerText()).resolves.toMatch(/^Window · 15:00–16:00 · No action items yet/);
      await q.getByTestId("action-add-text").fill("Book the next meeting room");
      await q.getByTestId("action-add").click();
      await q.getByRole("button", { name: "Remove Book the next meeting room" }).waitFor();
      await page.keyboard.press("Escape");
      await expect(chip.innerText()).resolves.toBe("📝 1/1");
      // The footer stays readable: the planned line is one line across the card, not squeezed by the chips.
      const load = await row.getByTestId("win-load").boundingBox(), card = await row.locator(".window-card").boundingBox();
      expect(load!.height).toBeLessThan(30);
      expect(load!.width).toBeGreaterThan(card!.width * 0.7);
      await shot(page, `p77-foot-${dev}`);
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors).toEqual([]);
      await close();
    });
  });
}
