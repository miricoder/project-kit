import { afterAll, describe, expect, it } from "vitest";
import type { Locator } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors } from "./helpers.ts";

afterAll(closeBrowser);

/** Scroll a control to the middle of the screen first: the fixed bottom bar can cover the last rows. */
const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };

/** iPhone-sized demo workspace on Plan → Windows, with the clock at Wednesday 3 March 2027, 18:20. */
async function windowsOnPhone() {
  const ctx = await (await launch()).newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e))); (page as unknown as { errors: string[] }).errors = errors;
  await page.clock.setFixedTime(new Date("2027-03-03T18:20:00"));
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  await page.locator(".bottomnav").getByRole("link", { name: "Plan" }).click();
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
  await page.getByTestId("view-windows").waitFor();
  return { page, close: () => ctx.close() };
}

describe("Windows mode", () => {
  it("Scenario: Run a window on my phone from plan to close-out", async () => {
    const { page, close } = await windowsOnPhone();
    await page.getByRole("button", { name: "Build my day" }).click();
    const titles = () => page.getByTestId("window-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-title")));
    await expect(titles()).resolves.toEqual(["Workout + travel", "Get ready · breakfast", "Work 9–5", "Growth", "Growth", "Chores + cooking", "Growth", "Sleep"]);
    await expect(page.getByTestId("window-now").innerText()).resolves.toMatch(/NOW · 40 min left/i);

    // Give the live window a goal, success criteria and plans.
    await page.getByRole("button", { name: /Growth, 17:00 to 19:00, now/ }).click();
    const sheet = page.getByTestId("window-sheet");
    await sheet.getByLabel("What is this window for?").fill("Build portfolio site");
    await sheet.getByLabel("New criterion").fill("Home page layout finished");
    await sheet.getByRole("button", { name: "Add criterion" }).click();
    await sheet.getByLabel("New criterion").fill("Project descriptions");
    await sheet.getByLabel("Target number (optional)").fill("3");
    await sheet.getByRole("button", { name: "Add criterion" }).click();
    await sheet.getByRole("button", { name: "One more: Project descriptions" }).click();
    await sheet.getByRole("button", { name: "One more: Project descriptions" }).click();
    for (const t of ["Pick a domain name", "Export project photos"]) { await sheet.getByLabel("New plan").fill(t); await sheet.getByRole("button", { name: "Add plan" }).click(); }
    await (await mid(sheet.getByRole("checkbox", { name: "Export project photos" }))).check();
    await expect(sheet.getByTestId("window-alerts").locator("legend").innerText()).resolves.toMatch(/2 reminders/);
    await (await mid(sheet.getByRole("button", { name: "Save", exact: true }))).click();
    await expect(page.locator('[data-title="Build portfolio site"]').innerText()).resolves.toMatch(/0\/2 criteria met · 2 plans/);

    // Close it: mark criteria, rate focus, decide where the unfinished plan goes.
    await page.getByRole("button", { name: /Build portfolio site, 17:00 to 19:00, now/ }).click();
    await (await mid(page.getByTestId("window-close-now"))).click();
    const co = page.getByTestId("closeout");
    await co.getByRole("radiogroup", { name: "Home page layout finished" }).getByText("Met").click();
    await (await mid(co.getByRole("radiogroup", { name: "Focus" }).getByText("4"))).click();
    await expect(co.getByTestId("closeout-score").innerText()).resolves.toBe("83%");
    await expect(co.getByTestId("closeout-item").innerText()).resolves.toMatch(/Pick a domain name/);
    await (await mid(co.getByTestId("closeout-save"))).click();
    await expect(page.locator('[data-title="Build portfolio site"]').innerText()).resolves.toMatch(/83%/);
    // The unfinished plan moved into the next window, with its record.
    const next = page.getByTestId("window-row").nth(4);
    await expect(next.innerText()).resolves.toMatch(/1 plan/);
    await expect(page.getByTestId("analysis-score").innerText()).resolves.toBe("83%");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Choose a planning style and test a compressed day", async () => {
    const { page, close } = await windowsOnPhone();
    await page.getByRole("tab", { name: "Style & what-if" }).click();
    await page.getByTestId("windows-style").getByText("Deep work", { exact: true }).click();
    await page.getByRole("button", { name: "Build my day" }).click();
    await expect(page.locator('[data-title="Plan tomorrow"]').count()).resolves.toBe(1);
    await (await mid(page.getByRole("button", { name: "Batch cooking (chores ÷ 2)" }))).click();
    await expect(page.getByTestId("whatif-result").innerText()).resolves.toMatch(/\+0\.5 h a day · \+3\.5 h a week/);
    await (await mid(page.getByRole("button", { name: "Try 3 × 2 h sleeps" }))).click();
    await expect(page.getByTestId("whatif-sleep").innerText()).resolves.toMatch(/Under 7 h of sleep/);
    await close();
  });

  it("Scenario: Bring a plan back from Claude", async () => {
    const { page, close } = await windowsOnPhone();
    await page.getByRole("tab", { name: "Plan with Claude" }).click();
    await page.getByTestId("windows-claude").getByText("See what is shared").click();
    await expect(page.getByTestId("claude-brief").innerText()).resolves.toMatch(/no finances[\s\S]*Must-haves:[\s\S]*Work 9–5/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    const reply = 'Sure.\n```north-plan\n{"windows":[{"date":"2027-03-04","start":"17:30","end":"19:30","title":"Deep work: portfolio","category":"growth","criteria":[{"text":"Draft 2 case studies","target":2}]}]}\n```';
    await page.getByTestId("claude-paste").fill(reply);
    await page.getByTestId("claude-paste").blur();
    await expect(page.getByTestId("claude-preview").innerText()).resolves.toMatch(/1 window on 1 day[\s\S]*Deep work: portfolio · Draft 2 case studies \(2\)/);
    await (await mid(page.getByTestId("claude-apply"))).click();
    await expect(page.getByTestId("windows-date").innerText()).resolves.toMatch(/Mar 4/);
    await expect(page.locator('[data-title="Deep work: portfolio"]').innerText()).resolves.toMatch(/from Claude/);
    await close();
  });
});
