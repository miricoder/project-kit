import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, yesStarted } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 151 (PBI 56, FEAT-PLAN-002 PBI-1, 2, 7): select many plans and change them at once, Undo every change,
 * a More menu with rename, repeat and split remaining time, and the keyboard on a computer.
 * Synthetic demo only, 3 Mar 2027.
 */
const nav = (page: Page) => page.locator('nav[aria-label="Primary"]:visible');
const flat = (t: string) => t.replace(/\s+/g, " ").trim();
const mode = async (page: Page) => {
  await nav(page).getByRole("link", { name: "Plan" }).click();
  const tab = page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" });
  if ((await tab.getAttribute("aria-pressed")) !== "true") await tab.click();
  await page.getByTestId("view-windows").waitFor();
};
const at = async (page: Page, hhmm: string) => {
  await page.clock.setFixedTime(new Date(`2027-03-03T${hhmm}:00`));
  await nav(page).getByRole("link", { name: "Compass" }).click();
  await mode(page);
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
};
const PLANS = ["Draft the budget", "Call the bank", "Review the roadmap"];

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: I select several plans and change, complete or delete them at once, with Undo", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      try {
        await page.clock.setFixedTime(new Date("2027-03-03T09:00:00"));
        await page.goto(baseURL() + "/");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
        await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
        await mode(page);
        await page.getByTestId("start-window").click();
        await page.getByLabel("Or minutes").fill("120");
        await page.getByTestId("start-go").click();
        const f = page.getByRole("form", { name: "Add a plan" });
        for (const p of PLANS) { await f.getByLabel("New plan").fill(p); await f.getByRole("button", { name: "Add", exact: true }).click(); }
        const row = (t: string) => page.getByTestId("win-plan").filter({ hasText: t });
        for (const p of PLANS) await row(p).waitFor();

        // Select mode: a box on each plan; tapping a plan selects it instead of opening it.
        await page.getByTestId("bulk-toggle").click();
        const panel = page.getByTestId("bulk-panel");
        await expect(panel.getByTestId("bulk-count").innerText()).resolves.toBe("0 selected");
        await expect(panel.getByTestId("bulk-complete").isDisabled()).resolves.toBe(true);
        await row(PLANS[0]!).getByTestId("row-select").check();
        await row(PLANS[1]!).locator(".win-plan-main").click();
        await expect(page.getByRole("dialog", { name: "Plan" }).count()).resolves.toBe(0);
        await expect(panel.getByTestId("bulk-count").innerText()).resolves.toBe("2 selected");
        const chips = (await panel.getByTestId("bulk-chip").allInnerTexts()).map(flat);
        expect(chips).toEqual([`${PLANS[0]!} ×`, `${PLANS[1]!} ×`]);

        // A planned cost on each, in one go, then Undo.
        await panel.getByTestId("bulk-edit-toggle").click();
        await panel.getByTestId("bulk-cost").fill("15");
        if (SHOTS) await panel.screenshot({ path: `${SHOTS}/bulk151-panel-${device}.png` });
        await panel.getByTestId("bulk-apply").click();
        await expect(page.getByTestId("undo-toast").innerText().then(flat)).resolves.toMatch(/^2 plans cost added\. Undo/);
        for (const p of PLANS.slice(0, 2)) await expect(row(p).getByTestId("row-cost").innerText()).resolves.toBe("$15");
        await expect(row(PLANS[2]!).getByTestId("row-cost").innerText()).resolves.toBe("+$");
        await page.getByTestId("undo-btn").click();
        for (const p of PLANS.slice(0, 2)) await expect(row(p).getByTestId("row-cost").innerText()).resolves.toBe("+$");

        // A bad change is refused with the reason.
        await panel.getByTestId("bulk-edit-toggle").click();
        await panel.getByTestId("bulk-start").fill("16:00");
        await expect(panel.getByTestId("bulk-problem").innerText()).resolves.toBe("Pick a day for the new time.");
        await expect(panel.getByTestId("bulk-apply").isDisabled()).resolves.toBe(true);
        await panel.getByTestId("bulk-start").fill("");

        // Status for both, then Complete both.
        await panel.getByTestId("bulk-status").selectOption("in_progress");
        await panel.getByTestId("bulk-apply").click();
        await expect(page.getByTestId("undo-toast").innerText().then(flat)).resolves.toMatch(/^2 plans set to in progress\./);
        await expect(panel.getByTestId("bulk-status").count()).resolves.toBe(0);
        await panel.getByTestId("bulk-complete").click();
        await expect(page.getByTestId("undo-toast").innerText().then(flat)).resolves.toMatch(/^2 plans done\./);
        for (const p of PLANS.slice(0, 2)) await expect(row(p).getAttribute("class")).resolves.toMatch(/\bdone\b/);
        await expect(panel.getByTestId("bulk-count").innerText()).resolves.toBe("0 selected");

        // Delete asks once, then Undo brings it back.
        await row(PLANS[2]!).getByTestId("row-select").check();
        await panel.getByTestId("bulk-delete").click();
        await panel.getByTestId("bulk-delete-yes").click();
        await expect(page.getByTestId("undo-toast").innerText().then(flat)).resolves.toMatch(/^1 plan deleted\./);
        await expect(row(PLANS[2]!).count()).resolves.toBe(0);
        await page.getByTestId("undo-btn").click();
        await row(PLANS[2]!).waitFor();
        await page.getByTestId("bulk-toggle").click();
        await expect(page.getByTestId("bulk-panel").count()).resolves.toBe(0);
        await expect(page.getByTestId("row-select").count()).resolves.toBe(0);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    });

    it("Scenario: More on a plan renames it, makes it repeat and splits the remaining time", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      try {
        await page.clock.setFixedTime(new Date("2027-03-03T09:00:00"));
        await page.goto(baseURL() + "/");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
        await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
        await mode(page);
        await page.getByTestId("start-window").click();
        await page.getByLabel("Or minutes").fill("120");
        await page.getByTestId("start-go").click();
        const f = page.getByRole("form", { name: "Add a plan" });
        for (const p of PLANS) { await f.getByLabel("New plan").fill(p); await f.getByRole("button", { name: "Add", exact: true }).click(); }
        const row = (t: string) => page.getByTestId("win-plan").filter({ hasText: t });
        await row(PLANS[2]!).waitFor();

        // Rename in place.
        await row(PLANS[2]!).getByTestId("row-more").click();
        await row(PLANS[2]!).getByTestId("row-rename").click();
        await page.getByTestId("row-rename-input").fill("Review the Q2 roadmap");
        await page.getByTestId("row-rename-save").click();
        await row("Review the Q2 roadmap").waitFor();
        await expect(page.getByTestId("undo-toast").innerText().then(flat)).resolves.toMatch(/^Renamed to Review the Q2 roadmap\./);

        // Make it repeat.
        const r = row("Review the Q2 roadmap");
        await r.getByTestId("row-more").click();
        await r.getByTestId("row-repeat-every").selectOption("weekly");
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/bulk151-more-${device}.png` });
        await r.getByTestId("row-repeat").click();
        await expect(page.getByTestId("undo-toast").innerText().then(flat)).resolves.toMatch(/^Review the Q2 roadmap repeats every week\./);
        await expect(r.innerText()).resolves.toContain("↻ every week");

        // 90 minutes planned, 40 worked: split keeps 40 and puts 50 in a new plan right after it.
        await row(PLANS[0]!).locator(".win-plan-main").click();
        const sheet = page.getByRole("dialog", { name: "Plan" });
        await sheet.getByLabel("Duration (minutes)").fill("90");
        await sheet.getByRole("button", { name: "Save", exact: true }).click();
        await expect(row(PLANS[0]!).getByTestId("row-more").click().then(() => row(PLANS[0]!).getByTestId("row-split").count())).resolves.toBe(0);
        await row(PLANS[0]!).getByTestId("row-more").click();
        await row(PLANS[0]!).getByTestId("row-clock-in").click();
        await at(page, "09:40");
        await row(PLANS[0]!).getByTestId("row-stop").click();
        await yesStarted(page);
        await page.getByTestId("stop-note").getByTestId("stop-later").click();
        await row(PLANS[0]!).first().getByTestId("row-more").click();
        await row(PLANS[0]!).first().getByTestId("row-split").click();
        await expect(page.getByTestId("undo-toast").innerText().then(flat)).resolves.toMatch(/^Draft the budget: 40 min kept, 50 min in a new plan\./);
        const titles = (await page.getByTestId("win-plan").locator(".ptext").allInnerTexts()).filter((t) => t.startsWith("Draft the budget"));
        expect(titles).toEqual(["Draft the budget", "Draft the budget (rest)"]);
        await page.getByTestId("undo-btn").click();
        await expect(row("Draft the budget (rest)").count()).resolves.toBe(0);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    });

    if (device === "desktop") it("Scenario: On a computer the keyboard moves, opens, selects and completes plans", async () => {
      const ctx = await (await launch()).newContext({ viewport: { width: 1280, height: 800 } });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      try {
        await page.clock.setFixedTime(new Date("2027-03-03T09:00:00"));
        await page.goto(baseURL() + "/");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
        await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
        await mode(page);
        await page.getByTestId("start-window").click();
        await page.getByLabel("Or minutes").fill("120");
        await page.getByTestId("start-go").click();
        const f = page.getByRole("form", { name: "Add a plan" });
        for (const p of PLANS) { await f.getByLabel("New plan").fill(p); await f.getByRole("button", { name: "Add", exact: true }).click(); }
        await page.getByTestId("win-plan").filter({ hasText: PLANS[2]! }).waitFor();
        await page.locator("body").click({ position: { x: 2, y: 2 } });
        const focused = () => page.locator(".win-plan.kfocus .ptext").innerText();
        await page.keyboard.press("j");
        const first = await focused();
        await page.keyboard.press("j");
        const second = await focused();
        expect(second).not.toBe(first);
        await page.keyboard.press("k");
        await expect(focused()).resolves.toBe(first);
        await page.keyboard.press("Enter");
        await page.getByRole("dialog", { name: "Plan" }).waitFor();
        await page.keyboard.press("Escape");
        await page.locator("body").click({ position: { x: 2, y: 2 } });
        await page.keyboard.press(" ");
        await page.getByTestId("bulk-panel").waitFor();
        await expect(page.getByTestId("bulk-count").innerText()).resolves.toBe("1 selected");
        await page.keyboard.press("Escape");
        await expect(page.getByTestId("bulk-panel").count()).resolves.toBe(0);
        await page.keyboard.press("c");
        await expect(page.locator(".win-plan.kfocus").getAttribute("class")).resolves.toMatch(/\bdone\b/);
        await expect(page.getByTestId("undo-toast").innerText().then(flat)).resolves.toMatch(/ done\. Undo/);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    });
  });
}
