import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;

/**
 * Slice 134 (PBI 8.2, deck slide 17, dashboard B): Try a what-if, one tap under Safe to spend today. Each choice is
 * a closed box; opening one shows cash at the end of that month and Safe to spend/day, before → after. Nothing is
 * real until Apply, which has Undo. Synthetic demo on 1 Apr 2027.
 */
const navOf = (page: Page, phone: boolean) => page.getByTestId(phone ? "bar-r1" : "nav-r1");
const tab = (page: Page, phone: boolean, name: string) => navOf(page, phone).getByRole("link", { name, exact: true }).click();
const flat = (t: string) => t.replace(/\s+/g, " ").trim();

for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: Try a what-if: open a box, try it, apply it, undo it", async () => {
      const phone = device === "phone";
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      try {
        await page.clock.setFixedTime(new Date("2027-04-01T08:00:00"));
        await page.goto(baseURL() + "/?layout=r1");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
        await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
        await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });

        await tab(page, phone, "Money");
        const calm = page.getByTestId("money-calm");
        await calm.waitFor();
        await calm.getByTestId("whatif-open").click();
        const wi = calm.getByTestId("whatif");
        await expect(wi.getByTestId("wi-head").innerText().then(flat)).resolves.toBe("Cash on Apr 30 $6,990 if nothing changes");
        await expect(wi.getByText("2 choices are waiting. Open one:").count()).resolves.toBe(1);
        const box = (id: string) => wi.locator(`[data-testid="wi-box"][data-id="${id}"]`);
        const fest = box("goal:g-fest"), run = box("goal:g-maybe");
        await expect(wi.getByTestId("wi-box").evaluateAll((els) => els.map((e) => e.getAttribute("data-id")))).resolves.toEqual(["goal:g-fest", "goal:g-maybe"]);

        // Open a box: the festival week is not counted now; yes lowers cash on 31 Jul and leaves today's safe to spend.
        await fest.getByRole("button", { name: /Take the Demo festival week\?/ }).click();
        await expect(fest.getByTestId("wi-cash").innerText()).resolves.toBe("$7,360 → $5,910");
        await expect(fest.getByTestId("wi-safe").innerText()).resolves.toBe("$1,422 → $1,422");
        if (SHOTS) await calm.screenshot({ path: `${SHOTS}/whatif134-${device}.png` });
        await fest.getByRole("button", { name: "Try yes" }).click();
        await expect(fest.getByTestId("wi-trying").innerText()).resolves.toBe("Trying: yes");
        await expect(wi.getByTestId("wi-path").count()).resolves.toBe(1);

        // Paths add up: the marathon box starts from the path with the festival week in.
        await run.getByRole("button", { name: /Take the Maybe: sample marathon\?/ }).click();
        const runCash = await run.getByTestId("wi-cash").innerText();
        await run.getByRole("button", { name: "Keep it" }).click();
        await fest.getByRole("button", { name: /Take the Demo festival week\?/ }).click();
        await fest.getByRole("button", { name: "Keep it" }).click();
        await expect(fest.getByTestId("wi-trying").count()).resolves.toBe(0);
        await run.getByRole("button", { name: /Take the Maybe: sample marathon\?/ }).click();
        const runAlone = await run.getByTestId("wi-cash").innerText();
        expect(runCash).not.toBe(runAlone);
        await run.getByRole("button", { name: "Keep it" }).click();

        // Nothing real until Apply; Apply writes it, Undo puts it back.
        await expect(wi.getByTestId("wi-apply").count()).resolves.toBe(0);
        await fest.getByRole("button", { name: /Take the Demo festival week\?/ }).click();
        await fest.getByRole("button", { name: "Try yes" }).click();
        await wi.getByTestId("wi-apply").click();
        await expect(calm.getByTestId("wi-msg").innerText().then(flat)).resolves.toBe("Applied 1 choice to Money and Plan. Undo");
        await fest.getByRole("button", { name: /Take the Demo festival week\?/ }).click();
        await expect(fest.getByText("Counted now. The arrow shows no.").count()).resolves.toBe(1);
        await expect(fest.getByTestId("wi-cash").innerText()).resolves.toBe("$5,910 → $7,360");
        await calm.getByTestId("wi-msg").getByRole("button", { name: "Undo" }).click();
        await expect(calm.getByTestId("wi-msg").innerText()).resolves.toBe("Undone: Money and Plan are back as they were.");
        await expect(fest.getByText("Not counted now. The arrow shows yes.").count()).resolves.toBe(1);
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    }, 120_000);
  });
}
