import { afterAll, describe, expect, it } from "vitest";
import type { Locator } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors } from "./helpers.ts";

afterAll(closeBrowser);

/** Scroll a control to the middle of the screen first: the fixed bottom bar can cover the last rows. */
const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };

/** iPhone-sized demo workspace on Plan → Windows, with the clock at Wednesday 3 March 2027, 18:20. */
async function windowsOnPhone(installClock = false) {
  const ctx = await (await launch()).newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e))); (page as unknown as { errors: string[] }).errors = errors;
  if (installClock) await page.clock.install({ time: new Date("2027-03-03T18:20:00") });
  else await page.clock.setFixedTime(new Date("2027-03-03T18:20:00"));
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
  it("Scenario: Set my own windows in blocks, with timed plans that roll over", async () => {
    const { page, close } = await windowsOnPhone(true);
    // No growth windows made for me: the day shows empty slots only.
    await expect(page.getByTestId("window-row").count()).resolves.toBe(0);
    await expect(page.getByTestId("windows-dashboard").innerText()).resolves.toMatch(/No window running/);
    if (await page.getByTestId("show-earlier").count()) await page.getByTestId("show-earlier").click();
    expect(await page.getByTestId("window-slot").count()).toBeGreaterThan(3);

    // Settings: split the day into blocks with their own window lengths.
    await page.getByTestId("windows-settings-open").click();
    const set = page.getByTestId("windows-settings");
    await set.getByTestId("preset-blocks").click();
    await expect(set.getByTestId("block-row").count()).resolves.toBe(4);
    await (await mid(set.getByTestId("settings-save"))).click();
    // Free time already gone by today is folded away (slice 44); show it to see the whole day.
    if (await page.getByTestId("show-earlier").count()) await page.getByTestId("show-earlier").click();
    const slotTimes = () => page.getByTestId("window-slot").locator(".window-card").evaluateAll((els) => els.map((e) => e.querySelector(".small")!.textContent!.slice(0, 11)));
    await expect(slotTimes()).resolves.toEqual(["00:00–08:00", "08:00–11:00", "11:00–12:00", "12:00–14:00", "14:00–16:00", "16:00–18:00", "18:00–19:00", "19:00–20:00", "20:00–21:00", "21:00–22:00"]);

    // Start a 2-hour window now (18:20) and skip the label.
    await page.getByTestId("start-window").click();
    const st = page.getByTestId("start-sheet");
    await st.getByRole("button", { name: "2 h", exact: true }).click();
    await expect(st.getByTestId("start-preview").innerText()).resolves.toMatch(/18:20–20:20/);
    await st.getByTestId("start-go").click();
    await expect(page.getByTestId("win-live").innerText()).resolves.toMatch(/Window 1 · 18:20[\s\S]*NOW · 2:00 left/i);

    // Plans with a planned start and finish.
    await page.getByTestId("win-live").getByRole("button", { name: "Open Window 1 · 18:20" }).click();
    const sheet = page.getByTestId("window-sheet");
    for (const t of ["Pick a domain name", "Export project photos"]) { await sheet.getByLabel("New plan").fill(t); await sheet.getByRole("button", { name: "Add plan" }).click(); }
    await sheet.getByLabel("Pick a domain name planned start").fill("18:20");
    await sheet.getByLabel("Pick a domain name planned finish").fill("18:40");
    await sheet.getByLabel("Export project photos planned finish").fill("19:30");
    await (await mid(sheet.getByRole("checkbox", { name: "Export project photos" }))).check();
    await (await mid(sheet.getByRole("button", { name: "Save", exact: true }))).click();
    // Unnamed windows get a unique label: number and start time (slice 44).
    const live = page.getByTestId("window-row").first();
    await expect(live.getAttribute("data-title")).resolves.toBe("Window 1 · 18:20");
    await expect(live.innerText()).resolves.toMatch(/1\/2 done/);
    await expect(page.getByTestId("dash-done").innerText()).resolves.toBe("1/2");

    // 18:45: the domain plan missed its finish, but its window runs to 20:20, so it stays in it (slice 59).
    await page.clock.fastForward("25:00");
    await page.waitForTimeout(100);
    await expect(live.innerText()).resolves.toMatch(/Pick a domain name/);
    await expect(page.getByTestId("dash-rolled").innerText()).resolves.toBe("0");
    // 20:21: the window has ended with no window ahead: the plan waits in it for the close-out, never "no window".
    await page.clock.fastForward("01:36:00");
    await expect.poll(() => page.getByTestId("windows-ended").count()).toBe(1);
    await expect(live.innerText()).resolves.toMatch(/Pick a domain name/);
    await expect(page.getByTestId("tray-item").filter({ hasText: "Pick a domain name" }).count()).resolves.toBe(0);
    // Close it out and send the plan on for later today: it rolls over to the tray.
    await (await mid(page.getByTestId("windows-ended").getByRole("button", { name: /^Close out/ }))).click();
    const co = page.getByTestId("closeout");
    await co.getByTestId("closeout-item").filter({ hasText: "Pick a domain name" }).getByText("Later today").click();
    await (await mid(co.getByTestId("closeout-save"))).click();
    await expect.poll(() => page.getByTestId("dash-rolled").innerText()).toBe("1");
    await expect(page.getByTestId("windows-tray").innerText()).resolves.toMatch(/Pick a domain name[\s\S]*rolled 1×/);

    // Tap it in the tray and put it in an empty slot: that slot becomes a window.
    await (await mid(page.getByTestId("tray-item").filter({ hasText: "Pick a domain name" }))).click();
    await page.getByTestId("place-sheet").getByTestId("place-slot").filter({ hasText: "21:00" }).click();
    await expect(page.getByTestId("window-row").count()).resolves.toBe(2);
    await expect(page.locator('[data-title="Window 2 · 21:00"]').innerText()).resolves.toMatch(/21:00–22:00/);

    // Midnight: rest until 8, not scored.
    await page.clock.fastForward("03:39:00");
    await (await mid(page.getByRole("button", { name: "Today", exact: true }).first())).click().catch(() => {});
    // Yesterday's plan still waits in its ended window, so NORTH asks where it goes; leave it for now.
    await page.getByRole("dialog", { name: "Unfinished plans" }).waitFor();
    await page.keyboard.press("Escape");
    await page.getByTestId("start-rest").click();
    await page.getByTestId("start-sheet").getByTestId("start-go").click();
    await expect(page.getByTestId("win-live").innerText()).resolves.toMatch(/Sleep[\s\S]*rest, not scored/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Run a window on my phone from plan to close-out", async () => {
    const { page, close } = await windowsOnPhone();
    await page.getByTestId("start-window").click();
    await page.getByTestId("start-title").fill("Build portfolio site");
    await page.getByTestId("start-go").click();
    // Give the live window success criteria and plans.
    await page.getByTestId("win-live").getByRole("button", { name: "Open Build portfolio site" }).click();
    const sheet = page.getByTestId("window-sheet");
    await sheet.getByLabel("New criterion").fill("Home page layout finished");
    await sheet.getByRole("button", { name: "Add criterion" }).click();
    await sheet.getByLabel("New criterion").fill("Project descriptions");
    await sheet.getByLabel("Target number (optional)").fill("3");
    await sheet.getByRole("button", { name: "Add criterion" }).click();
    await sheet.getByRole("button", { name: "One more: Project descriptions" }).click();
    await sheet.getByRole("button", { name: "One more: Project descriptions" }).click();
    for (const t of ["Pick a domain name", "Export project photos"]) { await sheet.getByLabel("New plan").fill(t); await sheet.getByRole("button", { name: "Add plan" }).click(); }
    await (await mid(sheet.getByRole("button", { name: "Save", exact: true }))).click();
    await expect(page.locator('[data-title="Build portfolio site"]').innerText()).resolves.toMatch(/0\/2 done · 0\/2 criteria/);
    await page.getByRole("checkbox", { name: "Export project photos done" }).check();
    // Close it: mark criteria, rate focus, decide where the unfinished plan goes.
    await page.getByTestId("win-live").getByRole("button", { name: "Open Build portfolio site" }).click();
    await (await mid(page.getByTestId("window-close-now"))).click();
    const co = page.getByTestId("closeout");
    await co.getByRole("radiogroup", { name: "Home page layout finished" }).getByText("Met").click();
    await (await mid(co.getByRole("radiogroup", { name: "Focus" }).getByText("4"))).click();
    await expect(co.getByTestId("closeout-score").innerText()).resolves.toBe("83%");
    await expect(co.getByTestId("closeout-item").innerText()).resolves.toMatch(/Pick a domain name/);
    await (await mid(co.getByTestId("closeout-save"))).click();
    await expect(page.locator('[data-title="Build portfolio site"]').innerText()).resolves.toMatch(/83%/);
    await expect(page.getByTestId("analysis-score").innerText()).resolves.toBe("83%");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Drag a plan into a window on the laptop", async () => {
    const ctx = await (await launch()).newContext({ viewport: { width: 1280, height: 900 } });
    ctx.setDefaultTimeout(20_000);
    const page = await ctx.newPage();
    await page.clock.setFixedTime(new Date("2027-03-03T09:10:00"));
    await page.goto(baseURL() + "/");
    await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
    await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
    await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
    await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
    await page.goto(baseURL() + "/#/plan");
    // A plan typed for today, with no window yet.
    await page.getByTestId("view-windows").waitFor();
    const f = page.getByRole("form", { name: "Add a plan" });
    await f.getByLabel("New plan").fill("Write the quarterly review");
    await f.getByRole("button", { name: "Add", exact: true }).click();
    const item = page.getByTestId("tray-item").filter({ hasText: "Write the quarterly review" });
    await item.waitFor();
    if (await page.getByTestId("show-earlier").count()) await page.getByTestId("show-earlier").click();
    const slot = page.getByTestId("window-slot").filter({ hasText: "09:30–11:30" });
    await slot.scrollIntoViewIfNeeded();
    await item.dragTo(slot);
    await expect(page.getByTestId("window-row").filter({ hasText: "09:30–11:30" }).innerText()).resolves.toMatch(/09:30–11:30[\s\S]*0\/1 done/);
    // Same plan in Windows and Timeline: done there, done here.
    await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Timeline" }).click();
    await expect(page.getByTestId("lane-window").filter({ hasText: "09:30–11:30" }).innerText()).resolves.toMatch(/09:30–11:30[\s\S]*0\/1 done/);
    await page.getByTestId("tl-view").click();
    await page.getByTestId("tl-note").filter({ hasText: "Write the quarterly review" }).click();
    await expect(page.getByTestId("tl-details").innerText()).resolves.toMatch(/Window[\s\S]*Window \d+ · 09:30/);
    await page.getByTestId("tl-details").getByRole("button", { name: /Done/ }).click();
    await page.keyboard.press("Escape");
    // Time as currency: the done plan is earned time today.
    await page.getByTestId("time-money").getByRole("button", { name: "today" }).click();
    await expect(page.getByTestId("money-earned").innerText()).resolves.toMatch(/30 min earned of 30 min planned/);
    await expect(page.getByTestId("money-ratio").innerText()).resolves.toBe("100%");
    await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
    await expect(page.getByTestId("window-row").filter({ hasText: "09:30–11:30" }).innerText()).resolves.toMatch(/1\/1 done/);
    // The plan sits inside its window, ticked.
    await expect(page.getByRole("checkbox", { name: "Write the quarterly review done" }).isChecked()).resolves.toBe(true);
    await ctx.close();
  });

  it("Scenario: Choose a planning style and test a compressed day", async () => {
    const { page, close } = await windowsOnPhone();
    await page.getByRole("tab", { name: "Style & what-if" }).click();
    await page.getByTestId("windows-style").getByText("Deep work", { exact: true }).click();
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
