import { afterAll, describe, expect, it } from "vitest";
import type { BrowserContext, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors } from "./helpers.ts";

afterAll(closeBrowser);

/**
 * Planning in Windows (slice 41): the Notebook was folded into Windows. iPhone-sized demo workspace
 * (synthetic data), clock fixed at Wednesday 2027-03-03 09:10, opened on Plan → Windows.
 */
const TODAY = "2027-03-03", NOW = new Date(`${TODAY}T09:10:00`);
async function planOnPhone(): Promise<{ page: Page; ctx: BrowserContext; close: () => Promise<void> }> {
  const ctx = await (await launch()).newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark", acceptDownloads: true });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e))); (page as Page & { errors: string[] }).errors = errors;
  await page.clock.setFixedTime(NOW);
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  await openPlan(page);
  return { page, ctx, close: () => ctx.close() };
}
const openPlan = async (page: Page) => {
  await page.locator(".bottomnav").getByRole("link", { name: "Plan" }).click();
  const tab = page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" });
  if ((await tab.getAttribute("aria-pressed")) !== "true") await tab.click();
  await page.getByTestId("view-windows").waitFor();
};
const lock = async (page: Page) => {
  await page.getByRole("button", { name: "Lock NORTH on this device" }).click();
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByRole("button", { name: /^unlock/i }).click();
  await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
};
const quick = async (page: Page, ...lines: string[]) => {
  const f = page.getByRole("form", { name: "Add a plan" });
  for (const t of lines) { await f.getByLabel("New plan").fill(t); await f.getByRole("button", { name: "Add", exact: true }).click(); }
};
const tray = (page: Page) => page.getByTestId("tray-item").locator(".ptext").allInnerTexts();
const inWindows = (page: Page) => page.getByTestId("win-plan").locator(".ptext").allInnerTexts();
const openPlanSheet = async (page: Page, text: string) => {
  const inWin = page.getByTestId("win-plan").filter({ hasText: text });
  if (await inWin.count()) { await inWin.locator(".win-plan-main").click(); return; }
  await page.getByTestId("tray-item").filter({ hasText: text }).click();
  await page.getByTestId("place-sheet").getByTestId("place-edit").click();
};

describe("Planning in Windows", () => {
  it("Scenario: Plan my day inside windows without a Notebook", async () => {
    const { page, close } = await planOnPhone();
    // Two tabs only.
    await expect(page.getByRole("group", { name: "Plan mode" }).getByRole("button").allInnerTexts()).resolves.toEqual(["Timeline", "Windows", "Trips"]);   // Trips joined in slice 93
    // One line, read as it is typed.
    await page.getByLabel("New plan").fill("Call landlord 10:00 30m !high #money");
    await expect(page.getByTestId("qa-preview").innerText()).resolves.toMatch(/Call landlord[\s\S]*10:00–10:30[\s\S]*30 min[\s\S]*High[\s\S]*#money/);
    await page.getByRole("form", { name: "Add a plan" }).getByRole("button", { name: "Add", exact: true }).click();
    await quick(page, "Pay rent by 17:00 !", "Gym 7-8am !low");
    await expect(page.getByTestId("plan-day-summary-full").innerText()).resolves.toBe("3 plans · 2 high · 1 h 30 min");
    // No window yet: they wait, and say when they go into one by themselves.
    await expect(tray(page)).resolves.toEqual(["Gym", "Call landlord", "Pay rent"]);
    await expect(page.getByTestId("windows-tray").innerText()).resolves.toMatch(/go into a window at 09:30 by themselves/);
    // Make a window for the 09:30 slot, then type straight into it.
    await page.getByRole("button", { name: "Set a window 09:30 to 11:30" }).click();
    await page.getByTestId("window-sheet").getByRole("button", { name: "Save", exact: true }).click();
    const win = page.getByTestId("window-row").first();
    await expect(win.innerText()).resolves.toMatch(/09:30–11:30/);
    await win.getByRole("button", { name: /^Add a plan to/ }).click();
    await expect(page.getByTestId("qa-preview").innerText()).resolves.toMatch(/→/);
    await quick(page, "Draft the lease email 45m");
    await openPlanSheet(page, "Call landlord");
    await page.getByTestId("plan-window").selectOption({ index: 1 });
    await page.getByLabel("Notes").fill("Ask about subletting May to June");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(inWindows(page)).resolves.toEqual(["Call landlord", "Draft the lease email"]);
    await expect(page.getByTestId("win-load").first().innerText()).resolves.toBe("1 h 15 min of 2 h planned");
    // Done from the window.
    await page.getByRole("checkbox", { name: "Call landlord done" }).check();
    await expect(page.getByTestId("window-row").first().innerText()).resolves.toMatch(/1\/2 done/);
    await expect(page.getByTestId("plan-day-summary-full").innerText()).resolves.toMatch(/^4 plans · 1 done/);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Focus on the plan that matters now", async () => {
    const { page, close } = await planOnPhone();
    await page.getByTestId("start-window").click();
    await page.getByTestId("start-title").fill("Morning admin");
    await page.getByTestId("start-go").click();
    await quick(page, "Email the bank 09:15", "File receipts 09:40");
    const focus = page.getByTestId("win-focus");
    await expect(focus.innerText()).resolves.toMatch(/Do now[\s\S]*Email the bank[\s\S]*then File receipts/);
    await focus.getByRole("button", { name: "Mark Email the bank done" }).click();
    await expect(focus.innerText()).resolves.toMatch(/File receipts/);
    await focus.getByRole("button", { name: "Mark File receipts done" }).click();
    await expect(page.getByTestId("win-live").innerText()).resolves.toMatch(/Everything in this window is done/);
    await close();
  });

  it("Scenario: Clear finance data and keep my plans", async () => {
    // Owner bug report 2026-12-07: clearing the device also erased every plan, with no warning about plans.
    const { page, close } = await planOnPhone();
    await quick(page, "Daily plan that must survive");
    await page.locator(".bottomnav").getByRole("link", { name: "Settings" }).click();
    await page.getByRole("button", { name: "Clear data…" }).click();
    const dlg = page.getByRole("dialog", { name: "Clear NORTH data" });
    // The safe choice is the default, and erasing everything says how many plans would go.
    await expect(dlg.getByLabel(/Finance data only — keep my plans/).isChecked()).resolves.toBe(true);
    await dlg.getByLabel(/Everything on this device, including plans/).check();
    await expect(dlg.innerText()).resolves.toMatch(/\d+ plans? and the passphrase/);
    await dlg.getByLabel("Type DELETE to confirm").fill("DELETE");
    await expect(dlg.getByRole("button", { name: "Erase everything" }).isDisabled()).resolves.toBe(true);   // needs the backup acknowledgement
    await dlg.getByLabel(/Finance data only — keep my plans/).check();
    await dlg.getByRole("button", { name: "Clear finance data, keep plans" }).click();
    // Finances are gone (Today offers import), the same passphrase still unlocks, and the plan is still there.
    await page.locator(".bottomnav").getByRole("link", { name: "Compass" }).click();
    await page.getByTestId("get-started").waitFor();
    await openPlan(page);
    await lock(page);
    await expect(tray(page)).resolves.toContain("Daily plan that must survive");
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: A reminder appears on Today when it is due", async () => {
    const { page, close } = await planOnPhone();
    await quick(page, "Pay the deposit");
    await openPlanSheet(page, "Pay the deposit");
    await page.getByLabel("Remind me at").fill(`${TODAY}T09:09`);
    await page.getByRole("button", { name: "Save" }).click();
    await page.locator(".bottomnav").getByRole("link", { name: "Compass" }).click();
    const due = page.getByTestId("plan-reminder-due");
    await expect(due.innerText()).resolves.toMatch(/Pay the deposit/);
    await due.getByRole("button", { name: "Mark Pay the deposit done" }).click();
    await expect(page.getByTestId("plan-reminder-due").count()).resolves.toBe(0);
    await close();
  });

  it("Scenario: Send a card to iPhone Reminders", async () => {
    const { page, close } = await planOnPhone();
    await quick(page, "Book train & hotel later");
    await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Timeline" }).click();
    await page.getByTestId("later-chip").filter({ hasText: "Book train & hotel" }).click();
    await page.getByTestId("tl-plan-day").fill("2027-03-05");
    await page.keyboard.press("Escape");
    await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
    await page.getByRole("button", { name: "Next day" }).click();
    await page.getByRole("button", { name: "Next day" }).click();
    await openPlanSheet(page, "Book train & hotel");
    await page.getByLabel("Remind me at").fill("2027-03-05T09:00");
    // No setup: the share sheet gets the text (choose Reminders there).
    await page.evaluate(() => { (window as unknown as { shared: unknown[] }).shared = []; Object.defineProperty(navigator, "share", { configurable: true, value: async (d: unknown) => { (window as unknown as { shared: unknown[] }).shared.push(d); } }); });
    await page.getByTestId("plan-to-reminders").click();
    await expect(page.evaluate(() => (window as unknown as { shared: Array<{ text: string }> }).shared)).resolves.toEqual([{ text: "Book train & hotel\n2027-03-05 09:00" }]);
    // Calendar with an alert: a calendar file.
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("plan-to-calendar").click()]);
    expect(dl.suggestedFilename()).toBe("book-train-hotel.ics");
    const ics = (await (await dl.createReadStream()).toArray().then((c) => Buffer.concat(c as Buffer[]))).toString();
    expect(ics).toContain("DTSTART:20270305T090000");
    expect(ics).toContain("BEGIN:VALARM");
    // The optional one-tap Shortcut is still there for owners who made it.
    const href = await page.getByTestId("plan-to-shortcut").getAttribute("href");
    expect(href).toBe("shortcuts://run-shortcut?name=NORTH%20Reminder&input=text&text=" + encodeURIComponent("Book train & hotel\n2027-03-05 09:00"));
    await close();
  });

  it("Scenario: Move plans to different days", async () => {
    const { page, close } = await planOnPhone();
    await quick(page, "Wrong day A", "Wrong day B", "Stays here");
    // Each plan gets its own day in one step.
    await page.getByRole("button", { name: "Move plans to other days…" }).click();
    const sheet = page.getByTestId("plan-carry");
    await sheet.getByLabel("Where should Wrong day A go").selectOption("pick");
    await sheet.getByLabel("Day for Wrong day A").fill("2027-03-06");
    await sheet.getByLabel("Where should Wrong day B go").selectOption("tomorrow");
    await sheet.getByRole("button", { name: "Apply 2 changes" }).click();
    await expect(tray(page)).resolves.toEqual(["Stays here"]);
    await page.getByRole("button", { name: "Next day" }).click();
    await expect(tray(page)).resolves.toEqual(["Stays here", "Wrong day B"]);   // today's leftovers show on later days too
    // One plan can also be moved from its sheet, and a typed day goes straight there.
    await openPlanSheet(page, "Wrong day B");
    await page.getByRole("button", { name: "Tomorrow" }).click();
    await page.getByRole("button", { name: "Save" }).click();
    await quick(page, "Typed for Friday fri");
    await expect(page.getByTestId("windows-msg").innerText()).resolves.toMatch(/Added to Mar 5/);
    await page.getByRole("button", { name: "Next day" }).click();
    await page.getByRole("button", { name: "Next day" }).click();
    await expect(tray(page)).resolves.toEqual(expect.arrayContaining(["Wrong day A"]));
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Track each plan as Committed, In progress, Done or TBD", async () => {
    const { page, close } = await planOnPhone();
    await quick(page, "Draft report 30m", "Maybe gym");
    await openPlanSheet(page, "Draft report");
    await page.getByRole("radio", { name: "In progress" }).check();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("plan-day-summary-full").innerText()).resolves.toBe("2 plans · 1 in progress · 30 min");
    await openPlanSheet(page, "Draft report");
    await expect(page.getByRole("radio", { name: "In progress" }).isChecked()).resolves.toBe(true);
    await page.getByRole("radio", { name: "Done" }).check();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("plan-day-summary-full").innerText()).resolves.toBe("2 plans · 1 done");
    await expect(tray(page)).resolves.toEqual(["Maybe gym"]);   // done plans leave the waiting list
    await close();
  });

  it("Scenario: Decide where unfinished plans go on a new day", async () => {
    const { page, close } = await planOnPhone();
    await page.getByRole("button", { name: "Previous day" }).click();
    await quick(page, "Pay deposit", "Book dentist");
    // Coming back to NORTH later (lock and unlock remounts Plan): the prompt appears.
    await lock(page);
    const sheet = page.getByTestId("plan-carry");
    await sheet.waitFor();
    await expect(sheet.getByTestId("plan-carry-row").locator(".plan-row-title").allInnerTexts().then((t) => t.sort())).resolves.toEqual(["Book dentist", "Pay deposit"]);
    await sheet.getByLabel("Where should Book dentist go").selectOption("keep");
    await sheet.getByRole("button", { name: /^Apply/ }).click();
    await expect(page.getByTestId("plan-carry-banner").count()).resolves.toBe(0);
    await expect(tray(page)).resolves.toEqual(["Pay deposit"]);
    // Decided plans are not asked about again.
    await lock(page);
    await page.waitForTimeout(500);
    await expect(page.getByTestId("plan-carry").count()).resolves.toBe(0);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });
  // Slice 42 (owner feedback 2026-12-13): a plan in a window could only change its times, not its day.
  it("Scenario: Move a plan to another day and time and follow up on it", async () => {
    const { page, close } = await planOnPhone();
    await page.getByTestId("start-window").click();
    await page.getByTestId("start-title").fill("Admin");
    await page.getByTestId("start-go").click();
    await quick(page, "Reactivate membership 09:15 30m", "Send invoice 09:30");
    await expect(inWindows(page)).resolves.toEqual(["Reactivate membership", "Send invoice"]);
    // From the plan row: Monday at 10:00, waiting on a reply, with a reminder.
    await page.getByRole("button", { name: "Move Reactivate membership" }).first().click();
    const mv = page.getByTestId("move-sheet");
    await mv.getByRole("button", { name: "Mon 8" }).click();
    await mv.getByLabel("Time").fill("10:00");
    await mv.getByTestId("move-waiting").check();
    await mv.getByLabel("Waiting on", { exact: true }).fill("reply to my follow-up email");
    await expect(mv.getByTestId("move-remind").isChecked()).resolves.toBe(true);
    await expect(mv.getByTestId("move-preview").innerText()).resolves.toBe("Moves to Mon, Mar 8 at 10:00.");
    await mv.getByTestId("move-go").click();
    await expect(page.getByTestId("windows-msg").innerText()).resolves.toBe("Moved to Mon, Mar 8 at 10:00 · waiting · reminder set.");
    await expect(inWindows(page)).resolves.toEqual(["Send invoice"]);
    // From inside the window sheet: another plan to tomorrow, any time.
    await page.getByTestId("window-row").first().getByRole("button", { name: /Edit window/ }).click();
    await page.getByTestId("window-sheet").getByRole("button", { name: "Move Send invoice" }).click();
    await page.getByTestId("move-sheet").getByRole("button", { name: "Tomorrow" }).click();
    await page.getByTestId("move-go").click();
    await expect(page.getByTestId("windows-msg").innerText()).resolves.toBe("Moved to Thu, Mar 4 at 09:30 · reminder set.");   // it keeps its time
    await expect(inWindows(page)).resolves.toEqual([]);
    await page.getByRole("button", { name: "Next day" }).click();
    await expect(tray(page)).resolves.toEqual(["Send invoice"]);
    // On Monday it waits, says what for and when to follow up, and its reminder is set.
    for (let k = 0; k < 4; k++) await page.getByRole("button", { name: "Next day" }).click();
    await expect(page.getByTestId("windows-date").innerText()).resolves.toMatch(/Mon Mar 8/);
    await expect(page.getByTestId("tray-item").filter({ hasText: "Reactivate membership" }).innerText()).resolves.toMatch(/Waiting on reply to my follow-up email · follow up Mon, Mar 8 10:00/);
    await openPlanSheet(page, "Reactivate membership");
    await expect(page.getByRole("radio", { name: "Waiting" }).isChecked()).resolves.toBe(true);
    await expect(page.getByLabel("Starts").inputValue()).resolves.toBe("10:00");
    await expect(page.getByLabel("Finish or deadline").inputValue()).resolves.toBe("10:30");
    await expect(page.getByLabel("Remind me at").inputValue()).resolves.toBe("2027-03-08T10:00");
    // The plan sheet and Timeline offer the same move.
    await page.getByTestId("plan-move").click();
    await page.getByTestId("move-sheet").getByRole("button", { name: "Later · no date" }).click();
    await expect(page.getByTestId("move-preview").innerText()).resolves.toBe("Moves to Later, with no day.");
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Timeline" }).click();
    await expect(page.getByTestId("tl-view").count()).resolves.toBe(1);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Move a window and its plans to another day", async () => {
    const { page, close } = await planOnPhone();
    await page.getByRole("button", { name: "Set a window 09:30 to 11:30" }).click();
    await page.getByTestId("window-title").fill("Taxes");
    await page.getByTestId("window-sheet").getByLabel("New plan").fill("Gather forms");
    await page.getByTestId("window-sheet").getByRole("button", { name: "Add plan" }).click();
    await page.getByTestId("window-day").fill("2027-03-06");
    await page.getByTestId("window-sheet").getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByTestId("windows-msg").innerText()).resolves.toBe("Taxes moved to Sat, Mar 6 with its plans.");
    await expect(page.getByTestId("windows-date").innerText()).resolves.toMatch(/Sat Mar 6/);
    await expect(page.getByTestId("window-row").filter({ hasText: "Taxes" }).innerText()).resolves.toMatch(/09:30–11:30[\s\S]*Gather forms/);
    await page.locator(".windows-day").getByRole("button", { name: "Today", exact: true }).click();
    await expect(page.getByTestId("window-row").filter({ hasText: "Taxes" }).count()).resolves.toBe(0);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Repeat a plan and snooze a reminder", async () => {
    const { page, close } = await planOnPhone();
    await page.getByLabel("New plan").fill("Standup every weekday");
    await expect(page.getByTestId("qa-preview").innerText()).resolves.toMatch(/↻ Every weekday/);
    await page.getByRole("form", { name: "Add a plan" }).getByRole("button", { name: "Add", exact: true }).click();
    await quick(page, "Follow up landlord dec 20 10:00");
    await expect(page.getByTestId("windows-msg").innerText()).resolves.toBe("Added to Dec 20, 2027.");
    // Done today: tomorrow's comes by itself.
    await openPlanSheet(page, "Standup");
    await expect(page.getByTestId("plan-repeat").inputValue()).resolves.toBe("weekdays");
    await page.getByRole("radio", { name: "Done" }).check();
    await page.getByRole("button", { name: "Save" }).click();
    await page.getByRole("button", { name: "Next day" }).click();
    await expect(page.getByTestId("tray-item").filter({ hasText: "Standup" }).innerText()).resolves.toMatch(/↻ every weekday/);
    await page.locator(".windows-day").getByRole("button", { name: "Today", exact: true }).click();
    // Snooze a due reminder from Today.
    await quick(page, "Call the bank");
    await openPlanSheet(page, "Call the bank");
    await page.getByLabel("Remind me at").fill(`${TODAY}T09:05`);
    await page.getByRole("button", { name: "Save" }).click();
    await page.locator(".bottomnav").getByRole("link", { name: "Compass" }).click();
    await page.getByTestId("plan-reminder-due").getByRole("button", { name: "Snooze Call the bank for an hour" }).click();
    await expect(page.getByTestId("plan-reminder-due").count()).resolves.toBe(0);
    await expect(page.getByTestId("plan-reminders").innerText()).resolves.toMatch(/2027-03-03 10:10\s*Call the bank/);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });
  // Slice 43 (owner bug report 2026-12-13): "Give it a window" placed the plan but it stayed under "Needs a decision".
  it("Scenario: Give a stuck plan a window from How I did", async () => {
    const { page, close } = await planOnPhone();
    await page.getByTestId("start-window").click();
    await page.getByTestId("start-go").click();
    await quick(page, "Export project photos 09:12-09:20");
    // The plan clock runs when Plan opens: move the clock on and reopen Plan. Each time its window has ended,
    // close it out with the plan left for later (slice 59: plans wait in an ended window for the close-out);
    // NORTH places it in the next window, and after three windows it is stuck.
    for (const t of ["09:25", "11:31", "13:31", "15:31"]) {
      await page.clock.setFixedTime(new Date(`${TODAY}T${t}:00`));
      await page.locator(".bottomnav").getByRole("link", { name: "Compass" }).click();
      await openPlan(page);
      await page.waitForTimeout(300);
      if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
      if (await page.getByTestId("windows-ended").count()) {
        await page.getByTestId("windows-ended").getByRole("button", { name: /^Close out/ }).click();
        await page.getByTestId("closeout").getByTestId("closeout-save").click();
        await page.locator(".bottomnav").getByRole("link", { name: "Compass" }).click();
        await openPlan(page);
      }
    }
    const stuck = page.getByTestId("analysis-stuck");
    await expect(stuck.innerText()).resolves.toMatch(/Export project photos — carried 3×/);
    await stuck.getByRole("button", { name: "Give it a window…" }).click();
    // NORTH asks where it goes; a new window at the suggested free time.
    await expect(page.getByTestId("give-sheet").getByTestId("give-day").isVisible()).resolves.toBe(true);
    await page.getByTestId("give-sheet").getByTestId("give-new-go").click();
    await expect(page.getByTestId("analysis-note").innerText()).resolves.toMatch(/^Export project photos is in Window \d+ · \d\d:\d\d, today \d\d:\d\d–\d\d:\d\d/);
    await expect(page.getByTestId("analysis-stuck").count()).resolves.toBe(0);
    await expect(inWindows(page)).resolves.toContain("Export project photos");
    expect(pageErrors(page)).toEqual([]);
    await close();
  });
});
