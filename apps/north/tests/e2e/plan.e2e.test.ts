import { afterAll, describe, expect, it } from "vitest";
import type { BrowserContext, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors } from "./helpers.ts";

afterAll(closeBrowser);

/** iPhone-sized demo workspace (synthetic data), opened on the Plan notebook. */
async function planOnPhone(): Promise<{ page: Page; ctx: BrowserContext; close: () => Promise<void> }> {
  const ctx = await (await launch()).newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark", acceptDownloads: true });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e))); (page as Page & { errors: string[] }).errors = errors;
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
  await page.getByTestId("plan-page").waitFor();
};

async function tapPage(page: Page, x: number, y: number) {
  const box = (await page.getByTestId("plan-page").boundingBox())!;
  const k = box.width / 420;
  await page.mouse.click(box.x + x * k, box.y + y * k);
}
/** The loose-notes page. Board pages are gone (slice 39); a Lined paper page named Notes holds undated cards. */
async function notesTab(page: Page) {
  const tab = page.getByRole("tab", { name: "Notes" });
  if (!(await tab.count())) {
    await page.getByRole("button", { name: "Add a page" }).click();
    await page.getByLabel("Name (optional)").fill("Notes");
    await page.getByRole("button", { name: /^Lined paper/ }).click();
  }
  if ((await tab.getAttribute("aria-selected")) !== "true") await tab.click();
}
/** A note on the Notes page (the Add note button; there are no drawing tools). */
async function addNote(page: Page, text: string, extra?: (p: Page) => Promise<void>) {
  await notesTab(page);
  await page.getByRole("button", { name: "Add note", exact: true }).click();
  await page.getByLabel("Text").fill(text);
  if (extra) await extra(page);
  await page.getByRole("button", { name: "Save" }).click();
}
const lock = async (page: Page) => {
  await page.getByRole("button", { name: "Lock NORTH on this device" }).click();
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByRole("button", { name: /^unlock/i }).click();
  await page.getByTestId("plan-page").waitFor({ timeout: 30_000 });
};
const localStamp = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

describe("Plan notebook", () => {
  it("Scenario: Plan without drawing tools", async () => {
    // Owner feedback: pen, highlighter, eraser, shapes and arrows were not used. Planning is cards and days.
    const { page, close } = await planOnPhone();
    await expect(page.getByRole("tab").allInnerTexts()).resolves.toEqual(["Week"]);
    // The Board page type is gone (slice 39).
    await page.getByRole("button", { name: "Add a page" }).click();
    await expect(page.getByRole("button", { name: /^Board/ }).count()).resolves.toBe(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("toolbar", { name: "Planning tools" }).count()).resolves.toBe(0);
    for (const name of ["Pen", "Highlighter", "Eraser", "Connect two cards"]) await expect(page.getByRole("button", { name, exact: true }).count()).resolves.toBe(0);
    await expect(page.getByRole("button", { name: "Add note", exact: true }).count()).resolves.toBe(0);   // the Week page adds plans per day
    await addNote(page, "Sublet room?");
    await expect(page.locator('[data-testid="plan-card"][data-text="Sublet room?"]').count()).resolves.toBe(1);
    // It survives locking and unlocking (it is in the encrypted vault).
    await lock(page);
    await notesTab(page);
    await expect(page.locator('[data-testid="plan-card"][data-text="Sublet room?"]').count()).resolves.toBe(1);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Clear finance data and keep my plans", async () => {
    // Owner bug report 2026-12-07: clearing the device also erased every plan, with no warning about plans.
    const { page, close } = await planOnPhone();
    await addNote(page, "Daily plan that must survive");
    await page.locator(".bottomnav").getByRole("link", { name: "Workspace" }).click();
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
    await page.locator(".bottomnav").getByRole("link", { name: "Today" }).click();
    await page.getByTestId("get-started").waitFor();
    await openPlan(page);
    await lock(page);
    await notesTab(page);
    await expect(page.locator('[data-testid="plan-card"][data-text="Daily plan that must survive"]').count()).resolves.toBe(1);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Undo the last change", async () => {
    const { page, close } = await planOnPhone();
    await addNote(page, "Undo me");
    const cards = () => page.locator('[data-testid="plan-card"][data-text="Undo me"]').count();
    await expect(cards()).resolves.toBe(1);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await page.getByRole("button", { name: "Undo", exact: true }).click();   // the text, then the new card
    await expect.poll(cards).toBe(0);
    await page.getByRole("button", { name: "Redo", exact: true }).click();
    await page.getByRole("button", { name: "Redo", exact: true }).click();
    await expect.poll(cards).toBe(1);
    await close();
  });

  it("Scenario: A dated card shows on its day and on the board", async () => {
    const { page, close } = await planOnPhone();
    // A note on the board, dated to this week's Monday.
    const monday = new Date(); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    await addNote(page, "Call landlord", async (p) => {
      await p.getByLabel(/^Day/).fill(ymd(monday));
      await expect(p.getByTestId("plan-lives-on").innerText()).resolves.toMatch(/Week · Mon · Notes/);
    });
    await page.getByRole("tab", { name: "Week" }).click();
    await expect(page.locator('[data-testid="plan-card"][data-text="Call landlord"]').count()).resolves.toBe(1);
    await notesTab(page);
    const card = page.locator('[data-testid="plan-card"][data-text="Call landlord"]');
    await expect(card.count()).resolves.toBe(1);
    await expect(card.getByTestId("plan-card-elsewhere").textContent()).resolves.toBe("Week · Mon");
    // Edit it once on the board; the Week page shows the change.
    await card.click();
    await page.getByLabel("Text").fill("Call landlord about sublet");
    await page.getByRole("button", { name: "Save" }).click();
    await page.getByRole("tab", { name: "Week" }).click();
    await expect(page.locator('[data-testid="plan-card"][data-text="Call landlord about sublet"]').count()).resolves.toBe(1);
    await close();
  });

  it("Scenario: Add a live NORTH card", async () => {
    const { page, close } = await planOnPhone();
    await notesTab(page);
    await page.getByRole("button", { name: "Add NORTH card" }).click();
    await page.getByRole("button", { name: "Schengen days" }).click();
    const card = page.locator('[data-testid="plan-card"][data-text="Schengen days"]');
    await expect(card.textContent()).resolves.toMatch(/\d+ \/ 90 days left/);
    await page.getByRole("button", { name: "Add NORTH card" }).click();
    await page.getByRole("button", { name: "Rent (demo)" }).click();
    await expect(page.locator('[data-testid="plan-card"][data-text="Rent (demo)"]').textContent()).resolves.toMatch(/\$1,850 \/ month/);
    await close();
  });

  it("Scenario: A reminder appears on Today when it is due", async () => {
    const { page, close } = await planOnPhone();
    const past = localStamp(new Date(Date.now() - 60_000));
    await addNote(page, "Pay the deposit", async (p) => { await p.getByLabel("Remind me at").fill(past); });
    await page.locator(".bottomnav").getByRole("link", { name: "Today" }).click();
    const due = page.getByTestId("plan-reminder-due");
    await expect(due.innerText()).resolves.toMatch(/Pay the deposit/);
    await due.getByRole("button", { name: "Mark Pay the deposit done" }).click();
    await expect(page.getByTestId("plan-reminder-due").count()).resolves.toBe(0);
    await close();
  });

  it("Scenario: Send a card to iPhone Reminders", async () => {
    const { page, close } = await planOnPhone();
    await notesTab(page);
    await page.getByRole("button", { name: "Add note", exact: true }).click();
    await page.getByLabel("Text").fill("Book train & hotel");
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

  it("Scenario: Share a page as an image", async () => {
    const { page, close } = await planOnPhone();
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Share page" }).click()]);
    expect(dl.suggestedFilename()).toBe("north-week.png");
    const buf = await (await dl.createReadStream()).toArray().then((c) => Buffer.concat(c as Buffer[]));
    expect(buf.subarray(1, 4).toString()).toBe("PNG");
    expect(buf.length).toBeGreaterThan(5_000);
    await close();
  });

  it("Scenario: Open a day and plan it with priorities and deadlines", async () => {
    const { page, close } = await planOnPhone();
    await tapPage(page, 100, 150); // anywhere in Monday's frame (Select is the default tool)
    const dayView = page.getByTestId("plan-day");
    await dayView.waitFor();
    const add = async (text: string, prio: string, time: string) => {
      const f = page.getByRole("form", { name: "Add a plan" });
      await f.getByLabel("New plan").fill(text);
      await f.getByLabel("Priority").selectOption({ label: prio });
      await f.getByLabel("Deadline").fill(time);
      await f.getByRole("button", { name: "Add" }).click();
    };
    await add("Gym", "Low", "07:00");
    await add("Pay rent", "High", "17:00");
    await add("Call landlord", "High", "09:00");
    const titles = () => page.getByTestId("plan-day-row").locator(".plan-row-title").allInnerTexts();
    await expect(titles()).resolves.toEqual(["Call landlord", "Pay rent", "Gym"]);
    // Open one plan for the rest of the planner details.
    await page.getByRole("button", { name: /^Call landlord/ }).click();
    await page.getByLabel("Duration (minutes)").fill("30");
    await page.getByLabel("Category").fill("Money");
    await page.getByLabel("Notes").fill("Ask about subletting May to June");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("plan-day-row").first().innerText()).resolves.toMatch(/High priority · by 09:00 · 30 min · Money[\s\S]*Ask about subletting/);
    await page.getByRole("checkbox", { name: "Gym done" }).check();
    await expect(page.getByRole("list", { name: "Done plans" }).innerText()).resolves.toMatch(/Gym/);
    await expect(page.getByTestId("plan-day-summary-full").innerText()).resolves.toBe("3 plans · 1 done · 2 high · 30 min");
    // Back on the week overview the day shows its plans in priority order.
    await page.getByRole("button", { name: "‹ Week" }).click();
    await expect(page.getByTestId("plan-day-summary").first().textContent()).resolves.toBe("3 plans · 1 done · 2 high · 30 min");
    await expect(page.locator('[data-testid="plan-card"]').first().textContent()).resolves.toBe("09:00 Call landlord");
    await close();
  });

  it("Scenario: Scroll the notebook overview with one finger", async () => {
    const { page, close } = await planOnPhone();
    // There is no pen, so a one-finger swipe always scrolls the page.
    await expect(page.getByTestId("plan-page").evaluate((el) => getComputedStyle(el).touchAction)).resolves.toBe("pan-x pan-y");
    // No box inside the page scrolls vertically; the whole screen does.
    await expect(page.locator(".plan-scroll").evaluate((el) => el.scrollHeight - el.clientHeight)).resolves.toBeLessThanOrEqual(1);
    // Two fingers scroll too.
    const box = (await page.getByTestId("plan-page").boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const x = box.x + 150, y0 = Math.min(box.y + 300, 760);
    const pts = (dy: number) => [{ x, y: y0 + dy, id: 1 }, { x: x + 60, y: y0 + dy, id: 2 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(0) });
    for (let k = 1; k <= 10; k++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts(-k * 20) });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
    await close();
  });

  const ymd = (d: Date) => localStamp(d).slice(0, 10);
  const addPlans = async (page: Page, ...texts: string[]) => {
    const f = page.getByRole("form", { name: "Add a plan" });
    for (const t of texts) { await f.getByLabel("New plan").fill(t); await f.getByRole("button", { name: "Add" }).click(); }
  };
  const openToday = async (page: Page) => {
    await tapPage(page, 100, 150); await page.getByTestId("plan-day").waitFor();
    const todayBtn = page.getByTestId("plan-day").getByRole("button", { name: "Today", exact: true });
    if (await todayBtn.count()) await todayBtn.click();
  };

  it("Scenario: Focus on this week or one day", async () => {
    const { page, close } = await planOnPhone();
    await notesTab(page);
    const later = new Date(); later.setDate(later.getDate() + 40);
    await addNote(page, "Today card", (p) => p.getByLabel(/^Day/).fill(ymd(new Date())));
    await addNote(page, "Later card", (p) => p.getByLabel(/^Day/).fill(ymd(later)));
    await addNote(page, "Undated card");
    await expect(page.getByTestId("plan-card").count()).resolves.toBe(3);
    const focus = page.getByRole("group", { name: "Focus" });
    await focus.getByRole("button", { name: "Today" }).click();
    await expect.poll(() => page.getByTestId("plan-card").count()).toBe(1);
    await expect(page.getByTestId("plan-card").getAttribute("data-text")).resolves.toBe("Today card");
    await expect(page.getByTestId("plan-focus-status").innerText()).resolves.toMatch(/only · 2 cards hidden/);
    await focus.getByRole("button", { name: "This week" }).click();
    await expect(page.getByTestId("plan-card").count()).resolves.toBe(1);
    // On the Week page a focused day is one wide card that ends just after its last plan.
    await page.getByRole("tab", { name: "Week" }).click();
    await focus.getByRole("button", { name: "Today" }).click();
    await expect(page.locator('[data-testid^="plan-frame-"]').count()).resolves.toBe(1);
    await expect(page.getByTestId(`plan-frame-${ymd(new Date())}`).count()).resolves.toBe(1);
    const fit = async () => {
      const frame = (await page.getByTestId(`plan-frame-${ymd(new Date())}`).locator("rect").first().boundingBox())!;
      const last = (await page.getByTestId("plan-card").last().boundingBox())!;
      const pageBox = (await page.getByTestId("plan-page").boundingBox())!;
      return { gap: frame.y + frame.height - (last.y + last.height), pageEnd: pageBox.y + pageBox.height - (frame.y + frame.height) };
    };
    const f1 = await fit();
    expect(f1.gap).toBeGreaterThan(0); expect(f1.gap).toBeLessThan(40);          // ends after the last plan
    expect(f1.pageEnd).toBeLessThan(30);                                          // and the page ends with it
    await notesTab(page);
    await focus.getByRole("button", { name: "This week" }).click();
    // A specific day.
    await focus.getByLabel("Focus on a day").fill(ymd(later));
    await expect.poll(() => page.getByTestId("plan-card").getAttribute("data-text")).toBe("Later card");
    // The choice is remembered on this device, and nothing was deleted.
    await page.reload(); await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
    await page.getByRole("button", { name: /^unlock/i }).click();
    await openPlan(page);
    await notesTab(page);
    await expect(page.getByTestId("plan-focus-status")).toBeTruthy();
    await page.getByRole("button", { name: "Show all" }).click();
    await expect(page.getByTestId("plan-card").count()).resolves.toBe(3);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Move plans to different days", async () => {
    const { page, close } = await planOnPhone();
    await openToday(page);
    await addPlans(page, "Wrong day A", "Wrong day B", "Stays here");
    const inThree = new Date(); inThree.setDate(inThree.getDate() + 3);
    // Each plan gets its own day in one step.
    await page.getByRole("button", { name: "Move plans to other days…" }).click();
    const sheet = page.getByTestId("plan-carry");
    await sheet.getByLabel("Where should Wrong day A go").selectOption("pick");
    await sheet.getByLabel("Day for Wrong day A").fill(ymd(inThree));
    await sheet.getByLabel("Where should Wrong day B go").selectOption("tomorrow");
    await sheet.getByRole("button", { name: "Apply 2 changes" }).click();
    const titles = () => page.getByTestId("plan-day-row").locator(".plan-row-title").allInnerTexts();
    await expect(titles()).resolves.toEqual(["Stays here"]);
    await page.getByRole("button", { name: "Next day" }).click();
    await expect(titles()).resolves.toEqual(["Wrong day B"]);
    await page.getByRole("button", { name: "Next day" }).click();
    await page.getByRole("button", { name: "Next day" }).click();
    await expect(titles()).resolves.toEqual(["Wrong day A"]);
    // One plan can also be moved from its editor.
    await page.getByRole("button", { name: /^Wrong day A/ }).click();
    await page.getByRole("button", { name: "Tomorrow" }).click();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(titles()).resolves.toEqual([]);
    // Any time from the notebook: everything unfinished this week, all moved to one day at once.
    await page.getByRole("button", { name: "‹ Week" }).click();
    await page.getByRole("button", { name: "This week" }).first().click();
    await page.getByRole("button", { name: "Reschedule…" }).click();
    await expect(sheet.getByTestId("plan-carry-row").count()).resolves.toBeGreaterThanOrEqual(1);
    const nextWeek = new Date(); nextWeek.setDate(nextWeek.getDate() + 14);
    await sheet.getByLabel("Move all to a day").fill(ymd(nextWeek));
    await sheet.getByRole("button", { name: /^Apply \d+ change/ }).click();
    await openToday(page);
    await expect(titles()).resolves.toEqual([]);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Track each plan as Committed, In progress, Done or TBD", async () => {
    const { page, close } = await planOnPhone();
    await openToday(page);
    await addPlans(page, "Draft report", "Maybe gym", "Email bank", "Read lease");
    await page.getByLabel("Draft report status").selectOption({ label: "In progress" });
    await page.getByLabel("Maybe gym status").selectOption({ label: "TBD" });
    await page.getByLabel("Read lease status").selectOption({ label: "Done" });
    await expect(page.getByRole("list", { name: "In progress plans" }).innerText()).resolves.toMatch(/Draft report/);
    await expect(page.getByRole("list", { name: "Committed plans" }).innerText()).resolves.toMatch(/Email bank/);
    await expect(page.getByRole("list", { name: "TBD plans" }).innerText()).resolves.toMatch(/Maybe gym/);
    await expect(page.getByRole("list", { name: "Done plans" }).innerText()).resolves.toMatch(/Read lease/);
    await expect(page.getByTestId("plan-day-summary-full").innerText()).resolves.toBe("4 plans · 1 done · 1 in progress");
    // The editor shows the same status.
    await page.getByRole("button", { name: /^Draft report/ }).click();
    await expect(page.getByRole("radio", { name: "In progress" }).isChecked()).resolves.toBe(true);
    await page.getByRole("radio", { name: "Done" }).check();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("list", { name: "Done plans" }).innerText()).resolves.toMatch(/Draft report/);
    await close();
  });

  it("Scenario: Decide where unfinished plans go on a new day", async () => {
    const { page, close } = await planOnPhone();
    await openToday(page);
    await page.getByRole("button", { name: "Previous day" }).click();
    await addPlans(page, "Pay deposit", "Book dentist", "Finished thing");
    await page.getByRole("checkbox", { name: "Finished thing done" }).check();
    // Coming back to NORTH later (lock and unlock remounts Plan): the prompt appears.
    await lock(page);
    const sheet = page.getByTestId("plan-carry");
    await sheet.waitFor();
    await expect(sheet.getByTestId("plan-carry-row").locator(".plan-row-title").allInnerTexts()).resolves.toEqual(["Pay deposit", "Book dentist"]);
    await sheet.getByLabel("Where should Book dentist go").selectOption("keep");
    await sheet.getByRole("button", { name: /^Apply/ }).click();
    await expect(page.getByTestId("plan-carry-banner").count()).resolves.toBe(0);
    await openToday(page);
    await expect(page.getByTestId("plan-day-row").locator(".plan-row-title").allInnerTexts()).resolves.toEqual(["Pay deposit"]);
    await page.getByRole("button", { name: "Previous day" }).click();
    await expect(page.getByTestId("plan-day-row").locator(".plan-row-title").allInnerTexts()).resolves.toEqual(["Book dentist", "Finished thing"]);
    // Decided plans are not asked about again.
    await lock(page);
    await page.waitForTimeout(500);
    await expect(page.getByTestId("plan-carry").count()).resolves.toBe(0);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });
});
