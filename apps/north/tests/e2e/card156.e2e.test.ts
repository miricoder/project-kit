import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, yesStarted } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 156 (FEAT-PLAN-002 Figure 1): the window in focus as one dense card at the top of Plan: a ring of done, the window's
 * time, time planned, a plan table with status and cost, one action row for the chosen plan, and the bulk panel beside it.
 * Synthetic demo only, 3 Mar 2027.
 */
const nav = (page: Page) => page.locator('nav[aria-label="Primary"]:visible');
const flat = (t: string) => t.replace(/\s+/g, " ").trim();
const PLANS = ["Client strategy deep dive", "Q2 roadmap review", "Competitor analysis"];

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: The window in focus is one dense card with a ring, its time, a plan table and one row of actions", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      try {
        await page.clock.setFixedTime(new Date("2027-03-03T11:40:00"));
        await page.goto(baseURL() + "/");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
        await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
        await nav(page).getByRole("link", { name: "Plan" }).click();
        const tab = page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" });
        if ((await tab.getAttribute("aria-pressed")) !== "true") await tab.click();
        await page.getByTestId("start-window").click();
        await page.getByLabel("Or minutes").fill("180");
        await page.getByTestId("start-go").click();
        const card = page.getByTestId("plan-card");
        await card.waitFor();
        // The card comes before the old focus block.
        const order = await page.evaluate(() => { const a = document.querySelector("[data-testid=plan-card]")!, b = document.querySelector("[data-testid=win-live]")!; return !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); });
        expect(order).toBe(true);
        await expect(card.getByTestId("pc-range").innerText()).resolves.toBe("11:40 – 14:40");
        await expect(card.getByTestId("pc-ring").getAttribute("aria-label")).resolves.toBe("0% complete");

        // + Add plan item fills the window's composer.
        await card.getByTestId("pc-add").click();
        await expect(page.locator("#qa-input").evaluate((e) => e === document.activeElement)).resolves.toBe(true);
        const f = page.getByRole("form", { name: "Add a plan" });
        for (const p of PLANS) { await f.getByLabel("New plan").fill(`${p} 30m`); await f.getByRole("button", { name: "Add", exact: true }).click(); }
        const row = (t: string) => card.getByTestId("pc-row").filter({ hasText: t });
        for (const p of PLANS) await row(p).waitFor();
        await expect(card.getByTestId("pc-planned").innerText()).resolves.toBe("1h 30m planned");
        await expect(row(PLANS[0]!).getByTestId("pc-status").innerText().then(flat)).resolves.toBe("Planned");
        await expect(card.getByTestId("pc-chosen").innerText()).resolves.toContain(PLANS[0]!);
        await expect(card.getByTestId("pc-pause").isDisabled()).resolves.toBe(true);

        // Start the chosen plan: it is in progress; Pause stops it, Resume starts again, Complete finishes it.
        await card.getByTestId("pc-start").click();
        await expect(row(PLANS[0]!).getByTestId("pc-status").innerText().then(flat)).resolves.toBe("In progress");
        await card.getByTestId("pc-pause").click();
        await yesStarted(page);
        await page.getByTestId("stop-note").getByTestId("stop-later").click();
        await expect(row(PLANS[0]!).getByTestId("pc-status").innerText().then(flat)).resolves.toBe("Paused");
        await expect(card.getByTestId("pc-start").innerText().then(flat)).resolves.toContain("Resume");
        await card.getByTestId("pc-start").click();
        await card.getByTestId("pc-complete").click();
        await yesStarted(page);
        await expect(row(PLANS[0]!).getByTestId("pc-status").innerText().then(flat)).resolves.toBe("Done");
        await expect(card.getByTestId("pc-ring").getAttribute("aria-label")).resolves.not.toBe("0% complete");

        // Tap another plan to choose it; rename inline with the pencil; add a cost from the action row.
        await row(PLANS[1]!).getByTestId("pc-name").click();
        await expect(card.getByTestId("pc-chosen").innerText()).resolves.toContain(PLANS[1]!);
        await row(PLANS[1]!).getByTestId("pc-rename").click();
        await card.getByTestId("pc-title-input").fill("Q2 roadmap review + notes");
        await card.getByTestId("pc-title-input").press("Enter");
        await row("Q2 roadmap review + notes").waitFor();
        await expect(page.getByTestId("undo-toast").innerText().then(flat)).resolves.toMatch(/^Renamed to Q2 roadmap review \+ notes\./);
        await card.getByTestId("pc-addcost").click();
        await expect(page.getByRole("dialog").count()).resolves.toBe(1);
        await page.keyboard.press("Escape");

        // Reschedule opens the move sheet; More opens the plan's details.
        await card.getByTestId("pc-reschedule").click();
        await expect(page.getByRole("dialog").count()).resolves.toBe(1);
        await page.keyboard.press("Escape");
        await card.getByTestId("pc-more").click();
        await page.getByRole("dialog", { name: "Plan" }).waitFor();
        await page.keyboard.press("Escape");

        // Fold the list for an ultra-compact card, then show it again.
        await card.getByTestId("pc-fold").click();
        await expect(card.getByTestId("pc-folded").innerText()).resolves.toBe("3 plans · 2 open · tap ⤢ to show");
        await expect(card.getByTestId("pc-row").count()).resolves.toBe(0);
        await card.getByTestId("pc-fold").click();

        // Select several: boxes on each row and the bulk panel next to the card (below it on a phone).
        await card.getByTestId("pc-select-mode").click();
        await row(PLANS[2]!).getByTestId("pc-select").check();
        await row("Q2 roadmap review + notes").getByTestId("pc-select").check();
        const panel = page.getByTestId("pc-wrap").getByTestId("bulk-panel");
        await expect(panel.getByTestId("bulk-count").innerText()).resolves.toBe("2 selected");
        await expect(panel.getByTestId("bulk-status").isVisible()).resolves.toBe(true);
        const [cb, pb] = [await card.boundingBox(), await panel.boundingBox()];
        if (phone) expect(pb!.y).toBeGreaterThan(cb!.y + cb!.height - 1); else expect(pb!.x).toBeGreaterThan(cb!.x + cb!.width - 1);
        if (SHOTS) await page.getByTestId("pc-wrap").screenshot({ path: `${SHOTS}/card156-${device}.png` });
        await panel.getByTestId("bulk-cost").fill("15");
        await panel.getByTestId("bulk-apply").click();
        await expect(row(PLANS[2]!).getByTestId("pc-cost").innerText().then(flat)).resolves.toMatch(/^\$15\.00/);
        await panel.getByTestId("bulk-complete").click();
        await expect(card.getByTestId("pc-ring").getAttribute("aria-label")).resolves.toBe("100% complete");
        // Every plan done: the actions still work on the chosen plan, and Complete becomes Reopen (owner 2027-01-01).
        await card.getByTestId("pc-select-mode").click();
        await expect(card.getByTestId("pc-more").isDisabled()).resolves.toBe(false);
        await expect(card.getByTestId("pc-addcost").isDisabled()).resolves.toBe(false);
        await expect(card.getByTestId("pc-complete").innerText().then(flat)).resolves.toBe("↺ Reopen");
        await expect(card.getByTestId("pc-chosen").isVisible()).resolves.toBe(true);
        await card.getByTestId("pc-complete").click();
        await expect(card.getByTestId("pc-ring").getAttribute("aria-label")).resolves.not.toBe("100% complete");
        await expect(card.getByTestId("pc-complete").innerText().then(flat)).resolves.toBe("✔ Complete");

        // Touch targets are at least 44 px tall on the action row.
        for (const h of await card.locator(".pc-act").evaluateAll((es) => es.map((e) => e.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(44);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    }, 180_000);
  });
}
