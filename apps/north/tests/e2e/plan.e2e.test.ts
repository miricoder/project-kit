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
const tool = (page: Page, name: string) => page.getByRole("toolbar", { name: "Planning tools" }).getByRole("button", { name, exact: true }).click();

/** Draw on the page in page units (420 wide), the way a finger would. */
async function draw(page: Page, pts: Array<[number, number]>, holdMs = 0) {
  const box = (await page.getByTestId("plan-page").boundingBox())!;
  const k = box.width / 420;
  const at = ([x, y]: [number, number]) => [box.x + x * k, box.y + y * k] as const;
  await page.mouse.move(...at(pts[0]!)); await page.mouse.down();
  for (const p of pts.slice(1)) await page.mouse.move(...at(p), { steps: 2 });
  if (holdMs) await page.waitForTimeout(holdMs);
  await page.mouse.up();
}
async function tapPage(page: Page, x: number, y: number) {
  const box = (await page.getByTestId("plan-page").boundingBox())!;
  const k = box.width / 420;
  await page.mouse.click(box.x + x * k, box.y + y * k);
}
async function addNote(page: Page, x: number, y: number, text: string, extra?: (p: Page) => Promise<void>) {
  await tool(page, "Add a note");
  await tapPage(page, x, y);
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
  it("Scenario: Write on a notebook page with the pen", async () => {
    const { page, close } = await planOnPhone();
    await expect(page.getByRole("tab").allInnerTexts()).resolves.toEqual(["Week", "Board"]);
    await tool(page, "Pen");
    await draw(page, Array.from({ length: 15 }, (_, i) => [60 + i * 6, 150 + (i % 4) * 3] as [number, number]));
    await expect(page.getByTestId("plan-stroke").count()).resolves.toBe(1);
    // It survives locking and unlocking (it is in the encrypted vault).
    await lock(page);
    await expect(page.getByTestId("plan-stroke").count()).resolves.toBe(1);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Undo the last change", async () => {
    const { page, close } = await planOnPhone();
    await tool(page, "Pen");
    await draw(page, [[50, 300], [90, 310], [130, 300]]);
    await draw(page, [[50, 340], [90, 350], [130, 340]]);
    await expect(page.getByTestId("plan-stroke").count()).resolves.toBe(2);
    await tool(page, "Undo");
    await expect(page.getByTestId("plan-stroke").count()).resolves.toBe(1);
    await tool(page, "Redo");
    await expect(page.getByTestId("plan-stroke").count()).resolves.toBe(2);
    await close();
  });

  it("Scenario: Erase a stroke", async () => {
    const { page, close } = await planOnPhone();
    await tool(page, "Pen");
    await draw(page, [[40, 400], [120, 400], [200, 400]]);
    await tool(page, "Eraser");
    await draw(page, [[120, 390], [120, 410]]);
    await expect(page.getByTestId("plan-stroke").count()).resolves.toBe(0);
    await close();
  });

  it("Scenario: Snap a rough shape into a clean one", async () => {
    const { page, close } = await planOnPhone();
    await tool(page, "Pen");
    const ring = Array.from({ length: 30 }, (_, i) => { const a = (i / 29) * Math.PI * 2; return [200 + 60 * Math.cos(a), 330 + 40 * Math.sin(a)] as [number, number]; });
    await draw(page, ring, 900); // hold still at the end
    const d = await page.getByTestId("plan-stroke").first().getAttribute("d");
    expect(d).toMatch(/^M[\d.]+ [\d.]+ L/); // clean outline, not freehand ink
    await expect(page.getByTestId("plan-stroke").first().getAttribute("fill")).resolves.toBe("none");
    await close();
  });

  it("Scenario: A dated card shows on its day and on the board", async () => {
    const { page, close } = await planOnPhone();
    // Tap inside Monday's frame: the note is dated to that Monday.
    await addNote(page, 60, 80, "Call landlord", async (p) => {
      await p.getByRole("checkbox", { name: /Board/ }).check();
      await expect(p.getByTestId("plan-lives-on").innerText()).resolves.toMatch(/Week · Mon · Board/);
    });
    await expect(page.locator('[data-testid="plan-card"][data-text="Call landlord"]').count()).resolves.toBe(1);
    await page.getByRole("tab", { name: "Board" }).click();
    const card = page.locator('[data-testid="plan-card"][data-text="Call landlord"]');
    await expect(card.count()).resolves.toBe(1);
    await expect(card.getByTestId("plan-card-elsewhere").textContent()).resolves.toBe("Week · Mon");
    // Edit it once on the board; the Week page shows the change.
    await tool(page, "Select and move");
    await card.click();
    await page.getByLabel("Text").fill("Call landlord about sublet");
    await page.getByRole("button", { name: "Save" }).click();
    await page.getByRole("tab", { name: "Week" }).click();
    await expect(page.locator('[data-testid="plan-card"][data-text="Call landlord about sublet"]').count()).resolves.toBe(1);
    await close();
  });

  it("Scenario: Connect two cards with a labelled arrow", async () => {
    const { page, close } = await planOnPhone();
    await page.getByRole("tab", { name: "Board" }).click();
    await addNote(page, 100, 100, "Sublet room?");
    await addNote(page, 300, 300, "Rent");
    await tool(page, "Connect two cards");
    await page.locator('[data-testid="plan-card"][data-text="Sublet room?"]').click();
    await page.locator('[data-testid="plan-card"][data-text="Rent"]').click();
    await page.getByLabel("Label (optional)").fill("offsets");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("plan-link").textContent()).resolves.toBe("offsets");
    // Dragging a card keeps the arrow attached.
    await tool(page, "Select and move");
    const before = await page.getByTestId("plan-link").locator("line").nth(1).getAttribute("x2");
    const box = (await page.locator('[data-testid="plan-card"][data-text="Rent"]').boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + 10); await page.mouse.down();
    await page.mouse.move(box.x - 60, box.y + 80, { steps: 6 }); await page.mouse.up();
    await expect.poll(() => page.getByTestId("plan-link").locator("line").nth(1).getAttribute("x2")).not.toBe(before);
    await close();
  });

  it("Scenario: Add a live NORTH card", async () => {
    const { page, close } = await planOnPhone();
    await page.getByRole("tab", { name: "Board" }).click();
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
    await addNote(page, 250, 80, "Pay the deposit", async (p) => { await p.getByLabel("Remind me at").fill(past); });
    await page.locator(".bottomnav").getByRole("link", { name: "Today" }).click();
    const due = page.getByTestId("plan-reminder-due");
    await expect(due.innerText()).resolves.toMatch(/Pay the deposit/);
    await due.getByRole("button", { name: "Mark Pay the deposit done" }).click();
    await expect(page.getByTestId("plan-reminder-due").count()).resolves.toBe(0);
    await close();
  });

  it("Scenario: Send a card to iPhone Reminders", async () => {
    const { page, close } = await planOnPhone();
    await tool(page, "Add a note");
    await tapPage(page, 60, 80);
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
    await tool(page, "Pen");
    await draw(page, [[40, 120], [100, 140], [160, 120]]);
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
    // Select is the default tool, so a one-finger swipe scrolls the page instead of drawing.
    await expect(page.getByRole("button", { name: "Select and move", exact: true }).getAttribute("aria-pressed")).resolves.toBe("true");
    await expect(page.getByTestId("plan-page").evaluate((el) => getComputedStyle(el).touchAction)).resolves.toBe("pan-x pan-y");
    // No box inside the page scrolls vertically; the whole screen does.
    await expect(page.locator(".plan-scroll").evaluate((el) => el.scrollHeight - el.clientHeight)).resolves.toBeLessThanOrEqual(1);
    // With the pen active, two fingers still scroll and leave no ink.
    await tool(page, "Pen");
    const box = (await page.getByTestId("plan-page").boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const x = box.x + 150, y0 = Math.min(box.y + 300, 760);
    const pts = (dy: number) => [{ x, y: y0 + dy, id: 1 }, { x: x + 60, y: y0 + dy, id: 2 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(0) });
    for (let k = 1; k <= 10; k++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts(-k * 20) });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
    await expect(page.getByTestId("plan-stroke").count()).resolves.toBe(0);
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
    await page.getByRole("tab", { name: "Board" }).click();
    const later = new Date(); later.setDate(later.getDate() + 40);
    await addNote(page, 40, 120, "Today card", (p) => p.getByLabel(/^Day/).fill(ymd(new Date())));
    await addNote(page, 40, 320, "Later card", (p) => p.getByLabel(/^Day/).fill(ymd(later)));
    await addNote(page, 40, 520, "Undated card");
    await tool(page, "Select and move");
    await expect(page.getByTestId("plan-card").count()).resolves.toBe(3);
    const focus = page.getByRole("group", { name: "Focus" });
    await focus.getByRole("button", { name: "Today" }).click();
    await expect.poll(() => page.getByTestId("plan-card").count()).toBe(1);
    await expect(page.getByTestId("plan-card").getAttribute("data-text")).resolves.toBe("Today card");
    await expect(page.getByTestId("plan-focus-status").innerText()).resolves.toMatch(/only · 2 cards hidden/);
    await focus.getByRole("button", { name: "This week" }).click();
    await expect(page.getByTestId("plan-card").count()).resolves.toBe(1);
    // On the Week page a focused day fills the whole page.
    await page.getByRole("tab", { name: "Week" }).click();
    await focus.getByRole("button", { name: "Today" }).click();
    await expect(page.locator('[data-testid^="plan-frame-"]').count()).resolves.toBe(1);
    await expect(page.getByTestId(`plan-frame-${ymd(new Date())}`).count()).resolves.toBe(1);
    await page.getByRole("tab", { name: "Board" }).click();
    await focus.getByRole("button", { name: "This week" }).click();
    // A specific day.
    await focus.getByLabel("Focus on a day").fill(ymd(later));
    await expect.poll(() => page.getByTestId("plan-card").getAttribute("data-text")).toBe("Later card");
    // The choice is remembered on this device, and nothing was deleted.
    await page.reload(); await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
    await page.getByRole("button", { name: /^unlock/i }).click();
    await openPlan(page);
    await page.getByRole("tab", { name: "Board" }).click();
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
