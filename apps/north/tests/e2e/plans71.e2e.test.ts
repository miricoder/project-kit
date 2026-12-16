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

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`Upload costs and the template (slice 71) · ${dev}`, () => {
    it("Scenario: Upload the template and bank costs to their windows", async () => {
      const { page, errors, close } = await onDevice(phone);
      const wp = await makeWindow(page);
      await addOn(wp, "", "cost", "Race ticket", "190", "event");
      await wp.getByTestId("wp-tab-budget").click();
      await wp.getByTestId("budget-upload").click();
      const up = page.getByTestId("upload-costs");
      const [dl] = await Promise.all([page.waitForEvent("download"), up.getByTestId("costs-template").click()]);
      expect(dl.suggestedFilename()).toBe("north-costs-template.csv");
      await up.getByTestId("costs-file").setInputFiles(file("costs.csv", "date,description,amount,window,day,kind\n2027-01-04,Race ticket,190,Hyrox Glasgow,,event\n2027-01-18,Flight BER-GLA,405,Hyrox Glasgow,2027-03-10,flights\n"));
      await expect(up.getByTestId("costs-sum").innerText()).resolves.toBe("2 costs · 2 with a window");
      await shot(page, `p71-upload-${dev}`);
      await up.getByTestId("costs-add").click();
      await expect.poll(() => page.getByTestId("upload-costs").count()).toBe(0);
      const bt = page.getByTestId("budget-tab");
      await expect(bt.locator('[data-kind="event"]').innerText()).resolves.toMatch(/Event\s+\$190\s+\$190\s+\$0/);
      await expect(bt.locator('[data-kind="flights"]').innerText()).resolves.toMatch(/Flights\s+\$0\s+\$405\s+\$0/);
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Costs with no window wait, and duplicates are skipped", async () => {
      const { page, errors, close } = await onDevice(phone);
      await makeWindow(page);
      await page.keyboard.press("Escape");
      await expect.poll(() => page.getByTestId("window-page").count()).toBe(0);
      await nav(page, phone, "Compass");
      const card = page.getByTestId("compass-costs");
      await expect(card.innerText()).resolves.toContain("1 window with a budget · $0 spent of $0 planned");
      const bank = "Date,Description,Amount\n12/03/2027,TESCO GLASGOW,-18.40\n12/03/2027,TESCO GLASGOW,-18.40\n20/02/2027,AMZN Mktp,-35\n01/03/2027,Salary,2500\n";
      await card.getByTestId("compass-upload").click();
      const up = page.getByTestId("upload-costs");
      await up.getByTestId("costs-file").setInputFiles(file("bank.csv", bank));
      await expect(up.getByTestId("costs-sum").innerText()).resolves.toBe("3 costs · 1 with a window · 1 needs a window · 1 already added · 1 money-in row skipped");
      await up.getByLabel("Window for AMZN Mktp").selectOption({ label: "Hyrox Glasgow" });
      await expect(up.getByTestId("costs-add").innerText()).resolves.toBe("Add 2 costs");
      await shot(page, `p71-bank-${dev}`);
      await up.getByTestId("costs-add").click();
      await expect(page.getByTestId("compass-upload-msg").innerText()).resolves.toBe("2 costs added as spent.");
      await expect(card.innerText()).resolves.toContain("$53.40 spent of $0 planned");
      // The same file again: Tesco is already there.
      await card.getByTestId("compass-upload").click();
      await page.getByTestId("upload-costs").getByTestId("costs-file").setInputFiles(file("bank.csv", bank));
      await expect(page.getByTestId("costs-sum").innerText()).resolves.toContain("2 already added");
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors).toEqual([]);
      await close();
    });
  });
}
