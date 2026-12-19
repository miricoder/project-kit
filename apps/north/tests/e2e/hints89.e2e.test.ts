import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

// SYNTHETIC demo data only. Slice 89: Velocity vs time as currency as compact rows with ⓘ hints.
async function onTimeline(phone: boolean) {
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
  for (let i = 0; i < 3 && await page.getByRole("dialog").count(); i++) await page.keyboard.press("Escape");
  await (phone ? page.locator(".bottomnav").getByRole("link", { name: "Plan" }) : page.getByRole("link", { name: "Plan", exact: true }).first()).click();
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Timeline" }).click();
  const m = page.getByTestId("tl-story").getByTestId("measures");
  await m.waitFor();
  await m.evaluate((e) => e.scrollIntoView({ block: "center" }));
  return { page, m, errors, close: () => ctx.close() };
}
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`Velocity vs time as currency hints (slice 89) · ${dev}`, () => {
    it("Scenario: Velocity and time as currency show their numbers with the explanation behind a hint marker", async () => {
      const { page, m, errors, close } = await onTimeline(phone);
      const text = await m.innerText();
      // The numbers and what each covers are there; the help text and the 💡 box are not.
      expect(text).toMatch(/Time as currency[\s\S]*All windows · Today/);
      expect(text).toMatch(/Velocity[\s\S]*Trip and event windows/);
      expect(text).not.toMatch(/each counts 1|Planned minutes|Am I|💡/);
      await expect(m.getByTestId("measures-toggle").count()).resolves.toBe(0);
      await expect(m.getByTestId("measure-currency-now").innerText()).resolves.toBe(await page.getByTestId("story-budget").locator(".budget-big").innerText());
      await expect(m.getByTestId("measure-velocity-now").innerText()).resolves.toMatch(/windows?/);
      await expect(m.getByTestId("tip-open").count()).resolves.toBe(2);
      // Each name stays on one line; on a phone the rows stack, on a desktop they sit side by side.
      for (const id of ["measure-velocity", "measure-currency"]) expect((await m.getByTestId(id).locator("b").first().boundingBox())!.height).toBeLessThan(26);
      const a = (await m.getByTestId("measure-velocity").boundingBox())!, b = (await m.getByTestId("measure-currency").boundingBox())!;
      if (phone) {
        expect(b.y).toBeGreaterThanOrEqual(a.y + a.height - 1);
        expect((await m.boundingBox())!.height).toBeLessThan(240);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      } else expect(Math.abs(a.y - b.y)).toBeLessThan(2);
      await shot(page, `h89-timeline-${dev}`);
      expect(errors).toEqual([]);
      await close();
    }, 90_000);

    it("Scenario: Tapping a measure's hint marker opens its explanation and tapping away closes it", async () => {
      const { page, m, close } = await onTimeline(phone);
      const tip = m.getByTestId("measure-currency").getByTestId("tip-open");
      await expect(tip.getAttribute("aria-label")).resolves.toBe("What is this? (hint)");
      expect((await tip.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await tip.click();
      const pop = page.getByTestId("tip-pop");
      await expect(pop.innerText()).resolves.toMatch(/Time as currency counts planned minutes: finish a 2-hour plan and you earn 2 hours\. It answers: am I using my time well\? Timeline shows it for all windows\./);
      await shot(page, `h89-tip-${dev}`);
      await page.mouse.click(5, 5);
      await expect(pop.count()).resolves.toBe(0);
      await m.getByTestId("measure-velocity").getByTestId("tip-open").click();
      await expect(pop.innerText()).resolves.toMatch(/Velocity counts tasks \(each counts 1\) and money[\s\S]*am I on track for this trip or event\?/);
      await page.keyboard.press("Escape");
      await expect(pop.count()).resolves.toBe(0);
      await close();
    }, 90_000);
  });
}
