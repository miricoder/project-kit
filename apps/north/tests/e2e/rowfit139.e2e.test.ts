import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

/**
 * Slice 139 (owner screenshot 2026-12-29, desktop): in a window on a computer, plan names wrapped one letter per line
 * ("W / or / k", "T / a / r..") because the row's buttons sat beside the name whenever the screen was 560 px or wider,
 * however narrow the window card was. Now they sit beside it only when the list itself has room.
 */
const SHOTS = process.env.NORTH_SHOTS;
const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };
/** Each plan name's width in px and how many lines it takes. */
const names = (page: Page) => page.getByTestId("win-plan").locator(".win-plan-main .pbody").evaluateAll((els) => els.map((e) => {
  const r = e.getBoundingClientRect(), lh = parseFloat(getComputedStyle(e).lineHeight) || 20;
  const first = (e.querySelector(".ptext") ?? e) as HTMLElement;
  return { text: first.textContent ?? "", width: r.width, lines: Math.round(first.getBoundingClientRect().height / lh) };
}));

const sizes = [{ name: "phone", w: 390, h: 844, phone: true }, { name: "laptop", w: 1024, h: 768 }, { name: "desktop", w: 1280, h: 800 }, { name: "wide", w: 1600, h: 900 }] as const;
for (const sz of sizes) {
  describe(sz.name, () => {
    it("Scenario: Plan names in a window stay readable on a computer, with the buttons under them when the window is narrow", async () => {
      const phone = "phone" in sz;
      const ctx = await (await launch()).newContext(phone ? { viewport: { width: sz.w, height: sz.h }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: sz.w, height: sz.h }, colorScheme: "dark" });
      ctx.setDefaultTimeout(20_000);
      const page = await ctx.newPage();
      const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
      try {
        await page.clock.install({ time: new Date("2027-03-03T15:10:00") });
        await page.goto(baseURL() + "/");
        await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
        await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
        await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
        await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
        await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });
        await (phone ? page.locator(".bottomnav").getByRole("link", { name: "Plan" }) : page.getByRole("link", { name: "Plan", exact: true }).first()).click();
        await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
        await page.getByTestId("view-windows").waitFor();
        if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
        await page.getByTestId("start-window").click();
        const st = page.getByTestId("start-sheet");
        await st.getByTestId("start-time").fill("14:30");
        await st.getByRole("button", { name: "3 h", exact: true }).click();
        await st.getByTestId("start-go").click();
        const f = page.getByRole("form", { name: "Add a plan" });
        for (const t of ["Work", "Quantum", "North App Development", "Target Run"]) {
          await (await mid(f.getByLabel("New plan"))).fill(t);
          await f.getByRole("button", { name: "Add", exact: true }).click();
        }
        // Start two of them, so their rows carry the most buttons (cost, pause, done, more).
        for (const t of ["Work", "Target Run"]) {
          const row = page.getByTestId("win-plan").filter({ has: page.locator(".win-plan-main", { hasText: t }) });
          await (await mid(row.getByTestId("row-clock-in"))).click();
          if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
          await row.getByTestId("row-stop").waitFor();
        }
        await page.evaluate(() => window.scrollTo(0, 0));
        const got = await names(page);
        expect(got.map((n) => n.text)).toEqual(["Work", "Quantum", "North App Development", "Target Run"]);
        // Every name has room for at least 8 letters, and a short name is one line.
        for (const n of got) expect(n.width, `${n.text} at ${sz.w}px`).toBeGreaterThanOrEqual(90);
        for (const n of got.filter((x) => x.text.length <= 10)) expect(n.lines, `${n.text} at ${sz.w}px`).toBe(1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(sz.w);
        if (SHOTS) await (await mid(page.getByTestId("win-plan").first())).screenshot({ path: `${SHOTS}/rowfit139-${sz.name}.png` }).catch(() => {});
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/rowfit139-page-${sz.name}.png` });
        expect(errors).toEqual([]);
      } finally { await ctx.close(); }
    });
  });
}
