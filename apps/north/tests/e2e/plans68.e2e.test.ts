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


for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`Edit a window ahead and Plan ahead (slice 68) · ${dev}`, () => {
    it("Scenario: Change a window ahead's tasks and costs at any time", async () => {
      const { page, errors, close } = await onDevice(phone);
      const wp0 = await makeWindow(page);
      await addOn(wp0, "2027-03-12", "task", "Race 10:00");
      await addOn(wp0, "2027-03-12", "cost", "Hotel night", "180", "stay");
      await page.keyboard.press("Escape");
      await expect.poll(() => page.getByTestId("window-page").count()).toBe(0);
      // Later: open it again from Plan ahead and change everything.
      await top(page);
      await page.getByTestId("plan-ahead-open").click();
      await page.getByTestId("ahead-span").filter({ hasText: "Hyrox Glasgow" }).click();
      const wp = page.getByTestId("window-page");
      const d12 = wp.locator('[data-day="2027-03-12"]'), d13 = wp.locator('[data-day="2027-03-13"]');
      await (await mid(d12.getByRole("button", { name: "Edit Race 10:00" }))).click();
      const te = d12.getByTestId("task-edit");
      await te.getByTestId("edit-text").fill("Race 09:30");
      await te.getByTestId("edit-day").selectOption("2027-03-13");
      await te.getByTestId("edit-save").click();
      await expect(d13.getByRole("checkbox", { name: "Race 09:30 done" }).isVisible()).resolves.toBe(true);
      await expect(d12.getByTestId("day-task").count()).resolves.toBe(0);
      await (await mid(d12.getByRole("button", { name: "Edit Hotel night" }))).click();
      const ce = d12.getByTestId("cost-edit");
      await ce.getByTestId("edit-amount").fill("0");
      await ce.getByTestId("edit-save").click();
      await expect(ce.getByRole("alert").innerText()).resolves.toBe("Type an amount above 0.");
      await ce.getByTestId("edit-amount").fill("220");
      await ce.getByTestId("edit-day").selectOption("");
      await ce.getByTestId("edit-save").click();
      await expect(wp.getByTestId("window-whole").innerText()).resolves.toMatch(/Hotel night\s*· Stay\s*\$220/);
      await expect(wp.getByTestId("wp-budget").innerText()).resolves.toBe("$220");
      await expect(d12.getByTestId("day-cost").count()).resolves.toBe(0);
      await shot(page, `p68-edit-${dev}`);
      await (await mid(d13.getByRole("button", { name: "Edit Race 09:30" }))).click();
      await d13.getByTestId("edit-delete").click();
      await expect(wp.getByTestId("wp-tasks").innerText()).resolves.toBe("0 / 0");
      await (await mid(wp.getByTestId("window-whole").getByRole("button", { name: "Edit Hotel night" }))).click();
      await wp.getByTestId("window-whole").getByTestId("edit-delete").click();
      await expect(wp.getByTestId("wp-budget").innerText()).resolves.toBe("$0");
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Delete a window ahead", async () => {
      const { page, errors, close } = await onDevice(phone);
      const wp0 = await makeWindow(page);
      await addOn(wp0, "2027-03-12", "task", "Race 10:00");
      await addOn(wp0, "2027-03-12", "cost", "Hotel night", "180", "stay");
      await page.keyboard.press("Escape");
      await expect.poll(() => page.getByTestId("window-page").count()).toBe(0);
      await top(page);
      await page.getByTestId("plan-ahead-open").click();
      await page.getByTestId("ahead-span").filter({ hasText: "Hyrox Glasgow" }).click();
      const wp = page.getByTestId("window-page");
      await (await mid(wp.getByTestId("wp-delete"))).click();
      await expect(wp.getByRole("alertdialog").innerText()).resolves.toContain("Delete “Hyrox Glasgow” with its 1 task and $180 of costs?");
      await shot(page, `p68-delete-${dev}`);
      await wp.getByRole("button", { name: "Keep" }).click();
      await expect(wp.getByTestId("wp-budget").innerText()).resolves.toBe("$180");
      await (await mid(wp.getByTestId("wp-delete"))).click();
      await wp.getByTestId("wp-delete-yes").click();
      await expect.poll(() => page.getByTestId("window-page").count()).toBe(0);
      await top(page);
      await page.getByTestId("plan-ahead-open").click();
      const pa = page.getByRole("dialog", { name: "Plan ahead" });
      await expect(pa.getByTestId("ahead-calendar").isVisible()).resolves.toBe(true);
      await expect(pa.getByTestId("ahead-span").count()).resolves.toBe(0);
      await expect(pa.innerText()).resolves.not.toMatch(/Hyrox Glasgow|Race 10:00/);
      expect(errors).toEqual([]);
      await close();
    });

    it("Scenario: Plan ahead has New window and every window ahead", async () => {
      const { page, errors, close } = await onDevice(phone);
      await top(page);
      await expect(page.getByTestId("calendar-open").count()).resolves.toBe(0);
      // One Plan ahead button (no separate calendar); slice 84 adds Email windows beside it.
      await expect(page.locator(".ahead-actions button").evaluateAll((b) => b.map((e) => e.getAttribute("data-testid")))).resolves.toEqual(["plan-ahead-open", "email-windows-open"]);
      await page.getByTestId("plan-ahead-open").click();
      const up = page.getByRole("dialog", { name: "Plan ahead" });
      await expect(up.getByTestId("ahead-calendar").isVisible()).resolves.toBe(true);
      await expect(up.getByTestId("ahead-day").first().isVisible()).resolves.toBe(true);
      await page.keyboard.press("Escape");
      await makeWindow(page);
      await page.keyboard.press("Escape");
      await expect.poll(() => page.getByTestId("window-page").count()).toBe(0);
      await top(page);
      await page.getByTestId("plan-ahead-open").click();
      const row = up.getByTestId("ahead-span").filter({ hasText: "Hyrox Glasgow" });
      await expect(row.innerText()).resolves.toMatch(/in 7 days\s*Hyrox Glasgow\s*Mar 10 – Mar 15 · 0 \/ 0 tasks · \$0/);
      await shot(page, `p68-upcoming-${dev}`);
      await row.click();
      await expect(page.getByTestId("window-page").isVisible()).resolves.toBe(true);
      if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors).toEqual([]);
      await close();
    });
  });
}
