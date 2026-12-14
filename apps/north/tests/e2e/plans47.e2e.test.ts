import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors } from "./helpers.ts";

afterAll(closeBrowser);

const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };

/** Phone-sized demo workspace on Plan → Windows at Wednesday 3 March 2027, 15:10. */
async function onPhone() {
  const ctx = await (await launch()).newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e))); (page as unknown as { errors: string[] }).errors = errors;
  await page.clock.install({ time: new Date("2027-03-03T15:10:00") });
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  await page.locator(".bottomnav").getByRole("link", { name: "Plan" }).click();
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
  await page.getByTestId("view-windows").waitFor();
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
  return { page, close: () => ctx.close() };
}
const top = (page: Page) => page.evaluate(() => window.scrollTo(0, 0));
const addPlan = async (page: Page, text: string) => {
  const f = page.getByRole("form", { name: "Add a plan" });
  await (await mid(f.getByLabel("New plan"))).fill(text);
  await f.getByRole("button", { name: "Add", exact: true }).click();
};
const startHour = async (page: Page) => {
  await top(page);
  await page.getByTestId("start-window").click();
  const st = page.getByTestId("start-sheet");
  await st.getByRole("button", { name: "1 h", exact: true }).click();
  await st.getByTestId("start-go").click();
  await top(page);
};
const order = (page: Page) => page.getByTestId("win-plan").locator(".ptext").allInnerTexts();
const LONG = `${"Reactivate the membership and ask about the 4-week plan, the class times and the price. ".repeat(14).trim()}`;   // about 1,250 characters

describe("Plans: length, order and priority (slice 47)", () => {
  it("Scenario: Write a plan of 1,200 characters", async () => {
    const { page, close } = await onPhone();
    await startHour(page);
    expect(LONG.length).toBeGreaterThanOrEqual(1200);
    const box = page.getByRole("form", { name: "Add a plan" }).getByLabel("New plan");
    await (await mid(box)).fill(LONG);
    await expect(box.inputValue()).resolves.toHaveLength(LONG.length);
    // The box grows with the text instead of hiding it on one line.
    expect((await box.boundingBox())!.height).toBeGreaterThan(80);
    await page.getByRole("form", { name: "Add a plan" }).getByRole("button", { name: "Add", exact: true }).click();
    // Saved whole: the details sheet holds every character.
    await (await mid(page.getByTestId("win-plan").first().locator(".win-plan-main"))).click();
    await expect(page.getByRole("dialog").getByLabel("Text").inputValue()).resolves.toBe(LONG);
    await page.keyboard.press("Escape");
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: A long plan stays readable in its row", async () => {
    const { page, close } = await onPhone();
    // A long plan waiting with a long follow-up note: the text keeps the row's width, the details go underneath.
    await addPlan(page, `${LONG} later`);
    await startHour(page);
    await addPlan(page, LONG);
    // A long name with no spaces, clocked in, among several plans (owner screenshot 2026-12-14).
    const WORD = "2minsRuledesign_plan-improvements_for_the_windows_tab_and_the_clock_in_flow";
    for (const t of [WORD, "Email the printer", "Call the bank", "Pay rent"]) await addPlan(page, t);
    await (await mid(page.getByTestId("win-plan").getByRole("button", { name: `Clock in to ${WORD}` }))).click();
    const word = page.getByTestId("win-plan").filter({ hasText: "2minsRule" });
    await expect(word.getByTestId("row-clock-out").count()).resolves.toBe(1);
    await expect(word.locator(".pmeta").innerText()).resolves.toMatch(/^● in 15:10$/);
    for (const row of [page.getByTestId("tray-item").first(), page.getByTestId("win-plan").first(), word]) {
      await mid(row);
      const [rowBox, textBox] = [await row.boundingBox(), await row.locator(".ptext").boundingBox()];
      expect(textBox!.width / rowBox!.width).toBeGreaterThan(0.5);
      // Three lines at most in the list.
      expect(textBox!.height).toBeLessThan(90);
    }
    // Nothing may run off the phone's right edge; the element named is where it starts (wider than its parent).
    const wide = await page.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => { const p = e.parentElement; if (!p) return false;
      const r = e.getBoundingClientRect(), pr = p.getBoundingClientRect(); return r.right > 391 && (pr.right <= 391 || r.right > pr.right + 1); })
      .map((e) => `${e.tagName.toLowerCase()}.${String((e as HTMLElement).className)} w=${Math.round(e.getBoundingClientRect().width)} "${(e as HTMLElement).innerText?.slice(0, 40) ?? ""}"`).slice(0, 6));
    expect(wide).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Order plans in a window by dragging", async () => {
    const { page, close } = await onPhone();
    await startHour(page);
    for (const t of ["Email the printer", "Write the report !high", "Call the bank !low"]) await addPlan(page, t);
    await expect(order(page)).resolves.toEqual(["Write the report", "Email the printer", "Call the bank"]);
    await expect(page.getByTestId("win-focus").locator("strong").first().innerText()).resolves.toBe("Write the report");
    // Drag Call the bank by its handle onto the top half of the first row.
    const grip = await mid(page.getByTestId("win-plan").filter({ hasText: "Call the bank" }).getByTestId("plan-grip"));
    const g = (await grip.boundingBox())!, first = (await page.getByTestId("win-plan").first().boundingBox())!;
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await page.mouse.down();
    await page.mouse.move(g.x + g.width / 2, first.y + 6, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => order(page)).toEqual(["Call the bank", "Write the report", "Email the printer"]);
    await expect(page.getByTestId("windows-msg").innerText()).resolves.toMatch(/Call the bank moved\. Do now follows this order/);
    await top(page);
    await expect(page.getByTestId("win-focus").locator("strong").first().innerText()).resolves.toBe("Call the bank");
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Change a plan's priority with one tap and completion weighs it", async () => {
    const { page, close } = await onPhone();
    await startHour(page);
    for (const t of ["Write the report !high", "Call the bank !low"]) await addPlan(page, t);
    await (await mid(page.getByRole("checkbox", { name: "Write the report done" }))).check();
    // High done, low open: 3 of 4 points, not 1 of 2 plans.
    const pct = page.getByTestId("window-row").filter({ has: page.getByTestId("win-plan") }).locator(".pct").first();
    await expect(pct.innerText()).resolves.toBe("75%");
    await (await mid(page.getByRole("button", { name: "Priority of Call the bank: Low. Tap to change" }))).click();
    await expect(page.getByTestId("windows-msg").innerText()).resolves.toBe("Call the bank: High priority.");
    await expect(pct.innerText()).resolves.toBe("50%");
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: How I did counts only what has happened", async () => {
    const { page, close } = await onPhone();
    // How I did is the section open by default.
    const range = page.getByTestId("analysis-range");
    await mid(range);
    await expect(range.innerText()).resolves.toMatch(/^Today, .* · windows that have started$/);
    await page.getByTestId("windows-analysis").getByRole("button", { name: "7 days" }).click();
    await expect(range.innerText()).resolves.toMatch(/ – .* · windows that have started$/);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });
});
