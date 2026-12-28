import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors } from "./helpers.ts";

afterAll(closeBrowser);

/** iPhone-sized demo workspace (synthetic goals), opened on Goals. */
async function goalsOnPhone(init?: string) {
  const ctx = await (await launch()).newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" });
  if (init) await ctx.addInitScript(init);
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e))); (page as Page & { errors: string[] }).errors = errors;
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  return { page, close: () => ctx.close() };
}
const names = (page: Page) => page.getByTestId("goal-card").evaluateAll((els) => els.map((e) => e.getAttribute("data-name")));

describe("Goals", () => {
  it("Scenario: Review my goals at a glance on a phone", async () => {
    const { page, close } = await goalsOnPhone();
    // Today points at the next goal and the open decisions.
    const today = page.getByTestId("today-goals");
    await expect(today.innerText()).resolves.toMatch(/Next: Synthetic City 10K race · in \d+ days[\s\S]*2 goals still to decide/);
    await today.getByRole("button", { name: "Review goals" }).click();
    await page.getByTestId("view-goals").waitFor();
    await expect(page.getByTestId("goals-next").innerText()).resolves.toMatch(/Synthetic City 10K race[\s\S]*in \d+ days[\s\S]*BOOKED[\s\S]*\$990/i);
    await expect(page.getByTestId("goals-decide").innerText()).resolves.toMatch(/Demo festival week[\s\S]*waiting for tickets to go on sale[\s\S]*Maybe: sample marathon/);
    const card = page.locator('[data-testid="goal-card"][data-name="Demo festival week"]');
    await expect(card.innerText()).resolves.toMatch(/WAITING[\s\S]*Not in forecast[\s\S]*\$1,940[\s\S]*Race \/ event \$90[\s\S]*Living while away \$700[\s\S]*Latest: Added/i);
    await expect(page.getByTestId("goals-what-if").innerText()).resolves.toMatch(/If you said yes to the 2 open goals, the 12-month forecast would change by −\$/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Rearrange my goals and keep the order", async () => {
    const { page, close } = await goalsOnPhone();
    await page.locator(".bottomnav").getByRole("link", { name: "Goals" }).click();
    await expect(names(page)).resolves.toEqual(["Synthetic City 10K race", "Demo festival week", "Maybe: sample marathon"]);
    await page.getByRole("button", { name: "Move Maybe: sample marathon to the top" }).click();
    await expect.poll(() => names(page)).toEqual(["Maybe: sample marathon", "Synthetic City 10K race", "Demo festival week"]);
    // Drag with a finger on the handle: the festival goes to the top.
    await page.getByTestId("goal-card").first().evaluate((el) => el.scrollIntoView({ block: "start" }));
    const handle = page.getByRole("button", { name: "Drag to reorder Demo festival week" });
    const first = (await page.getByTestId("goal-card").first().boundingBox())!;
    const h = (await handle.boundingBox())!;
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await page.mouse.down();
    // Out of the bottom edge first (where the page scrolls itself), so the drop lands where it is aimed whatever the cards' heights.
    await page.mouse.move(h.x + h.width / 2, Math.min(h.y, 844 - 200));
    await page.mouse.move(h.x + h.width / 2, first.y + 100, { steps: 12 }); await page.mouse.up();
    await expect.poll(() => names(page)).toEqual(["Demo festival week", "Maybe: sample marathon", "Synthetic City 10K race"]);
    await page.getByRole("button", { name: "Move Synthetic City 10K race up" }).click();
    await expect.poll(() => names(page)).toEqual(["Demo festival week", "Synthetic City 10K race", "Maybe: sample marathon"]);
    // Kept after locking and unlocking.
    await page.getByRole("button", { name: "Lock NORTH on this device" }).click();
    await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
    await page.getByRole("button", { name: /^unlock/i }).click();
    await page.locator(".bottomnav").getByRole("link", { name: "Goals" }).click();
    await expect.poll(() => names(page)).toEqual(["Demo festival week", "Synthetic City 10K race", "Maybe: sample marathon"]);
    await close();
  });

  it("Scenario: Decide on a goal and see the latest change", async () => {
    const { page, close } = await goalsOnPhone();
    await page.locator(".bottomnav").getByRole("link", { name: "Goals" }).click();
    const before = await page.getByTestId("goals-in-plan").innerText();
    await page.getByRole("button", { name: "Going: Maybe: sample marathon", exact: true }).click();
    await expect.poll(() => page.getByTestId("goals-in-plan").innerText()).not.toBe(before);
    const card = page.locator('[data-testid="goal-card"][data-name="Maybe: sample marathon"]');
    await expect(card.innerText()).resolves.toMatch(/DECIDED[\s\S]*Latest: Undecided → Decided · Now counted in the forecast · just now/i);
    await expect(page.getByTestId("goals-decide").innerText()).resolves.not.toMatch(/sample marathon/);
    await expect(page.getByTestId("goals-latest").innerText()).resolves.toMatch(/Maybe: sample marathon: Undecided → Decided/);
    // Add a new goal through the sheet.
    await page.getByRole("button", { name: "Add goal" }).click();
    await page.getByLabel("Name").fill("Synthetic winter trip");
    await page.getByLabel("From", { exact: true }).fill("2027-12-10");
    await page.getByLabel("To", { exact: true }).fill("2027-12-20");
    await page.getByLabel("Flight", { exact: true }).fill("900");
    await page.getByLabel("Hotel", { exact: true }).fill("2040");
    await expect(page.getByRole("radio", { name: /Undecided/ }).isChecked()).resolves.toBe(true);   // a new goal starts undecided
    await page.getByLabel("Decide by").fill("2027-06-01");
    await page.getByRole("button", { name: "Save goal" }).click();
    await expect(names(page)).resolves.toContain("Synthetic winter trip");
    const added = page.locator('[data-testid="goal-card"][data-name="Synthetic winter trip"]');
    await expect(added.innerText()).resolves.toMatch(/UNDECIDED[\s\S]*Not in forecast[\s\S]*\$2,940[\s\S]*\$267\/day/i);
    await expect(page.getByTestId("goals-decide").innerText()).resolves.toMatch(/Synthetic winter trip/);
    await close();
  });

  it("Scenario: Set several reminders for a goal and add them to Calendar", async () => {
    const { page, close } = await goalsOnPhone();
    await page.locator(".bottomnav").getByRole("link", { name: "Goals" }).click();
    await page.getByRole("button", { name: "Add goal" }).click();
    await page.getByLabel("Name").fill("Synthetic spring race");
    await page.getByLabel("From", { exact: true }).fill("2027-12-10");
    const picker = page.getByTestId("goal-alerts");
    // Defaults: 2 weeks, 1 week and 1 day before, each shown with its time and NORTH wording.
    await expect(page.getByTestId("goal-alerts-preview").locator("li").allInnerTexts()).resolves.toEqual([
      expect.stringMatching(/Nov 26.*⚑ Synthetic spring race · in 2 weeks/), expect.stringMatching(/Dec 3.*in 1 week/), expect.stringMatching(/Dec 9.*in 1 day/)]);
    await picker.getByRole("button", { name: "2 weeks before" }).click();
    await picker.getByLabel("Custom reminder amount").fill("10");
    await picker.getByLabel("Custom reminder unit").selectOption("days");
    await picker.getByRole("button", { name: "Add reminder" }).click();
    await picker.getByRole("button", { name: "At the time" }).click();
    await expect(picker.locator("legend").innerText()).resolves.toMatch(/4 reminders/);
    await expect(page.getByTestId("goal-alerts-preview").innerText()).resolves.toMatch(/in 10 days[\s\S]*in 1 week[\s\S]*in 1 day[\s\S]*starts today/);
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("goal-to-calendar").click()]);
    expect(dl.suggestedFilename()).toBe("synthetic-spring-race.ics");
    const ics = (await (await dl.createReadStream()).toArray().then((c) => Buffer.concat(c as Buffer[]))).toString();
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(4);
    expect(ics).toContain("SUMMARY:⚑ Synthetic spring race · in 10 days");
    expect(ics).toContain("DTSTART:20271130T090000");
    await page.getByRole("button", { name: "Save goal" }).click();
    // All goals at once, from the list.
    await expect(page.getByTestId("goals-to-calendar").innerText()).resolves.toMatch(/All goals to Calendar · \d+ reminders/);
    const [all] = await Promise.all([page.waitForEvent("download"), page.getByTestId("goals-to-calendar").click()]);
    expect(all.suggestedFilename()).toBe("north-goals.ics");
    const allIcs = (await (await all.createReadStream()).toArray().then((c) => Buffer.concat(c as Buffer[]))).toString();
    expect(allIcs).toContain("Synthetic spring race · in 10 days");
    expect(allIcs).toContain("Synthetic City 10K race");
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: Find and turn on notifications in one place", async () => {
    let { page, close } = await goalsOnPhone();
    await page.locator(".bottomnav").getByRole("link", { name: "Goals" }).click();
    const card = page.getByTestId("notify-card");
    await expect(card.innerText()).resolves.toMatch(/Notifications/);
    const state = await page.getByTestId("notify-state").textContent();
    expect(["Off", "Blocked", "Not available here", "On"]).toContain(state);
    if (state === "Off") await expect(card.getByRole("button", { name: "Turn on notifications" }).count()).resolves.toBe(1);
    await close();
    // Allowed: it says so and can send a test notification.
    // Headless Chromium cannot grant notifications, so the browser's answer is stood in for.
    ({ page, close } = await goalsOnPhone(`(() => { const N = function () {}; N.permission = "granted"; N.requestPermission = async () => "granted";
      Object.defineProperty(window, "Notification", { configurable: true, value: N });
      ServiceWorkerRegistration.prototype.showNotification = async function (t) { window.__shown = [...(window.__shown || []), t]; }; })()`));
    await page.locator(".bottomnav").getByRole("link", { name: "Goals" }).click();
    await expect.poll(() => page.getByTestId("notify-state").textContent()).toBe("On");
    await page.getByRole("button", { name: "Send a test notification" }).click();
    await page.getByText("Test sent.").waitFor();
    await expect(page.evaluate(() => (window as unknown as { __shown?: string[] }).__shown)).resolves.toEqual(["⚑ NORTH test · in 1 week"]);
    // Settings has the same control.
    await page.locator(".bottomnav").getByRole("link", { name: "Settings" }).click();
    await expect(page.getByTestId("notify-state").textContent()).resolves.toBe("On");
    expect(pageErrors(page)).toEqual([]);
    await close();
  });
});
