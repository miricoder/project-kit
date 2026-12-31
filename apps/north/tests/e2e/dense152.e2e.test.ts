import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 152 (PBI 57, FEAT-PLAN-002 PBI-3): Today in a dense timeline: an hour gutter, windows that fold to one line,
 * a chip per plan with ✓ and ▶/⏸, a legend of the kinds of time, and the choice kept on this device.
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

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: I switch Today to a dense timeline, fold windows and work from the chips", async () => {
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
        for (const p of ["Inbox zero", "Client strategy deep dive"]) { await f.getByLabel("New plan").fill(p); await f.getByRole("button", { name: "Add", exact: true }).click(); }
        await page.getByTestId("win-plan").filter({ hasText: "Client strategy deep dive" }).waitFor();

        // The cards are the default; the timeline is one tap away.
        await expect(page.getByTestId("layout-cards").getAttribute("aria-pressed")).resolves.toBe("true");
        await page.getByTestId("layout-timeline").click();
        await page.getByTestId("dense-window").filter({ has: page.getByTestId("dense-chip").filter({ hasText: "Inbox zero" }) }).waitFor();
        // Pin the window by its id: once folded it no longer holds the chip.
        const winId = await page.getByTestId("dense-window").filter({ has: page.getByTestId("dense-chip").filter({ hasText: "Inbox zero" }) }).getAttribute("data-window-id");
        const win = page.locator(`[data-testid="dense-window"][data-window-id="${winId}"]`);
        await expect(page.getByTestId("win-plan").count()).resolves.toBe(0);
        await expect(page.getByTestId("tc-bar").isVisible()).resolves.toBe(true);
        await expect(win.locator(".dense-gutter span").first().innerText()).resolves.toBe("09:00");
        await expect(win.getByTestId("dense-sum").innerText()).resolves.toBe("0 of 2 done");
        const legend = (await page.getByTestId("dense-legend").innerText().then(flat));
        expect(legend).toContain("Shallow work 1");
        const chip = (t: string) => win.getByTestId("dense-chip").filter({ hasText: t });
        await expect(chip("Inbox zero").getAttribute("class")).resolves.toMatch(/\bk-shallow\b/);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/dense152-${device}.png` });

        // ✓ on a chip completes it, with Undo; ▶ clocks in and shows ⏸.
        await chip("Inbox zero").getByTestId("dense-done").click();
        await expect(win.getByTestId("dense-sum").innerText()).resolves.toBe("1 of 2 done");
        await expect(page.getByTestId("undo-toast").innerText().then(flat)).resolves.toMatch(/^Inbox zero done\./);
        await chip("Client strategy deep dive").getByTestId("dense-start").click();
        await chip("Client strategy deep dive").getByTestId("dense-stop").waitFor();
        // Tapping the text opens the plan.
        await chip("Inbox zero").locator(".dense-text").click();
        await page.getByRole("dialog", { name: "Plan" }).waitFor();
        await page.keyboard.press("Escape");

        // Fold the window to one line, open it again.
        await win.getByTestId("dense-head").click();
        await expect(win.getByTestId("dense-head").getAttribute("aria-expanded")).resolves.toBe("false");
        await expect(win.getByTestId("dense-chip").count()).resolves.toBe(0);
        await expect(win.getByTestId("dense-sum").innerText()).resolves.toBe("1 of 2 done");
        await win.getByTestId("dense-head").click();
        await chip("Inbox zero").waitFor();

        // The choice stays on this device.
        await page.reload();
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByRole("button", { name: /^unlock/i }).click();
        await page.getByTestId("layout-timeline").waitFor({ timeout: 30_000 });
        await expect(page.getByTestId("layout-timeline").getAttribute("aria-pressed")).resolves.toBe("true");
        await page.getByTestId("dense-window").first().waitFor();
        await page.getByTestId("layout-cards").click();
        await page.getByTestId("win-plan").filter({ hasText: "Inbox zero" }).waitFor();
        await expect(page.getByTestId("dense-window").count()).resolves.toBe(0);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    });
  });
}
