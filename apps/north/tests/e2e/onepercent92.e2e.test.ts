import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

// Slice 92 (Task 4): goals and habits with the 1% rule. A goal has a target effort; each day it should move
// at least 1% of it forward, counted only from finished plans, and Plan mode keeps today's goals in view.
const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

async function onDevice(phone: boolean) {
  const ctx = await (await launch()).newContext({ timezoneId: "America/New_York", permissions: ["clipboard-read", "clipboard-write"], ...(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" as const } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" as const }) });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  const outside: string[] = [];
  page.on("request", (r) => { if (!r.url().startsWith(baseURL()) && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) outside.push(r.url()); });
  await page.clock.install({ time: new Date("2027-03-01T09:10:00-05:00") });
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  const offer = page.getByTestId("sync-sheet");
  if (await offer.waitFor({ timeout: 8_000 }).then(() => true, () => false)) { await offer.getByRole("button", { name: "Not now" }).click({ timeout: 3_000 }).catch(() => undefined); await offer.waitFor({ state: "detached" }); }
  const nav = phone ? page.locator("nav.bottomnav") : page.locator("aside.sidebar nav");
  const goals = async () => { await nav.getByRole("link", { name: "Goals" }).click(); await page.getByTestId("effort-goals").waitFor(); };
  const plan = async () => {
    await nav.getByRole("link", { name: "Plan" }).click();
    await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
    await page.getByTestId("view-windows").waitFor();
    if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
  };
  return { page, errors, outside, goals, plan, close: () => ctx.close() };
}
async function addGoal(page: Page, kind: "goal" | "label", name: string, opts: { deadline?: string; hours?: string } = {}) {
  const card = page.getByTestId("effort-goals");
  await (await mid(card.getByRole("button", { name: kind === "goal" ? "Add a goal" : "Add a label", exact: true }))).click();
  const f = page.getByTestId("effort-add");
  await f.getByLabel(kind === "goal" ? "Goal" : /^Label/).fill(name);
  if (opts.deadline) await f.getByLabel("Finish by (optional)").fill(opts.deadline);
  if (opts.hours) await f.getByLabel("Target hours (optional)").fill(opts.hours);
  await f.getByRole("button", { name: "Add", exact: true }).click();
  await f.waitFor({ state: "detached" });
  return card.getByTestId("effort-row").filter({ hasText: name });
}
const noSideways = async (page: Page, phone: boolean) => { if (phone) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); };

for (const phone of [true, false]) {
  const dev = phone ? "phone" : "desktop";
  describe(`Goals and habits with the 1% rule (slice 92) · ${dev}`, () => {
    it("Scenario: A goal shows the 1% to move today, and only a finished plan counts", async () => {
      const { page, errors, outside, goals, plan, close } = await onDevice(phone);
      try {
        await goals();
        const row = await addGoal(page, "goal", "Learn quantum computing", { deadline: "2027-08-31", hours: "180" });
        await expect(row.getByTestId("effort-status").innerText()).resolves.toBe("On pace");
        await expect(row.getByTestId("effort-line").innerText()).resolves.toBe("Today 0 min of 1 h 48 min (1%) · not met yet");
        await expect(row.getByTestId("effort-meta").innerText()).resolves.toMatch(/0 min of 180 h done \(0%\) · by .*2027 · pace needed 0\.5% a day \(59 min\)/);
        await shot(page, `op92-goal-${dev}`);
        await noSideways(page, phone);

        // Plan mode shows it as today's goal; one tap adds a linked plan for today.
        await plan();
        const strip = page.getByTestId("goal-strip");
        const chip = strip.getByTestId("goal-chip").filter({ hasText: "Learn quantum computing" });
        await expect(chip.innerText()).resolves.toMatch(/today 0 min\/1 h 48 min/);
        await shot(page, `op92-strip-${dev}`);
        // Slice 124: Plan it puts today's 1% (1 h 48 min) in the next free slot.
        await chip.getByRole("button", { name: "Plan it: 1 h 48 min for Learn quantum computing" }).click();
        await expect(page.getByTestId("goal-undo").innerText()).resolves.toMatch(/^Planned: 1 h 48 min at \d\d:\d\d/);

        // Not finished yet: nothing counts.
        await goals();
        await expect(row.getByTestId("effort-line").innerText()).resolves.toBe("Today 0 min of 1 h 48 min (1%) · not met yet");

        // Finish it: the linked plan's minutes count and the day is met.
        await plan();
        const p = page.locator(".win-plan-main, .tray-item").filter({ hasText: "Learn quantum computing" }).first();
        await (await mid(p)).click();
        // It is in a window set for later; tapping it may offer Edit.
        const edit = page.getByRole("dialog").getByRole("button", { name: "Edit", exact: true });
        if (await edit.waitFor({ timeout: 3_000 }).then(() => true, () => false)) await edit.click();
        const sheet = page.getByRole("dialog");
        await expect(sheet.getByTestId("plan-goal").inputValue()).resolves.not.toBe("");
        await sheet.getByRole("radio", { name: "Done" }).check();
        await sheet.getByRole("button", { name: "Save", exact: true }).click();
        await sheet.waitFor({ state: "detached" });
        await top(page);
        await expect(page.getByTestId("goal-strip").innerText()).resolves.toMatch(/Today's 1% is met for every goal\.|\+1 more/);
        await strip.getByTestId("goal-more").click();
        await expect(chip.innerText()).resolves.toMatch(/today 1 h 48 min\/1 h 48 min ✓/);

        await goals();
        await expect(row.getByTestId("effort-line").innerText()).resolves.toBe("Today 1 h 48 min of 1 h 48 min (1%) · met ✓");
        await expect(row.getByTestId("effort-meta").innerText()).resolves.toMatch(/1 h 48 min of 180 h done \(1%\).*1-day streak$/);
        await page.getByTestId("effort-period").getByRole("button", { name: "Week" }).click();
        await expect(row.getByTestId("effort-line").innerText()).resolves.toBe("Last 7 days 1 h 48 min of 12.6 h (7%) · not met yet");
        await shot(page, `op92-met-${dev}`);
        expect(errors).toEqual([]);
        expect(outside).toEqual([]);
      } finally { await close(); }
    }, 180_000);

    it("Scenario: Claude sets a goal's target from a pasted reply, and a bad paste changes nothing", async () => {
      const { page, errors, outside, goals, close } = await onDevice(phone);
      try {
        await goals();
        const row = await addGoal(page, "goal", "Update my résumé", { deadline: "2027-03-08" });
        await expect(row.getByTestId("effort-status").innerText()).resolves.toBe("No target yet");
        await expect(row.getByTestId("effort-line").innerText()).resolves.toBe("Set a target to see your 1%.");
        await row.getByRole("button", { name: "Ask Claude for a target" }).click();
        const sheet = page.getByTestId("claude-target");
        const message = await sheet.getByTestId("target-message").inputValue();
        expect(message).toContain("Goal: Update my résumé · Kind: short deadline · Deadline: 2027-03-08 · Today: 2027-03-01");
        expect(message).toContain("NORTH-TARGET v1");
        expect(message).not.toMatch(/\$|balance|account/i);
        await sheet.getByRole("button", { name: "Copy message" }).click();
        await expect(sheet.getByRole("status").innerText()).resolves.toMatch(/Copied|Copy did not work/);

        await sheet.getByTestId("target-reply").fill("NORTH-TARGET v1\ntotal_hours: 6\nbudget: 900");
        await sheet.getByRole("button", { name: "Read the reply" }).click();
        await expect(sheet.getByTestId("target-error").innerText()).resolves.toMatch(/Not used: Unknown line "budget" \(line 3\)\. The block may have been edited\. Nothing was changed\./);
        expect(await sheet.getByTestId("target-preview").count()).toBe(0);

        await sheet.getByTestId("target-reply").fill("Here you go:\nNORTH-TARGET v1\ntotal_hours: 6\nweekly_hours: 6\nmilestones:\n- 2027-03-04 | First draft | 4\nfirst_plans:\n- Draft the summary | 45\nnotes: one push this week");
        await sheet.getByRole("button", { name: "Read the reply" }).click();
        const pv = sheet.getByTestId("target-preview");
        await expect(pv.innerText()).resolves.toMatch(/Target 6 h · 6 h a week · 1% is 4 min a day[\s\S]*First draft · 4 h[\s\S]*First plans for today: Draft the summary \(45 min\)/);
        await shot(page, `op92-claude-${dev}`);
        await pv.getByRole("button", { name: "Approve" }).click();
        await sheet.waitFor({ state: "detached" });
        await expect(page.getByTestId("effort-msg").innerText()).resolves.toBe("Target set: 6 h; 1 first plan added for today.");
        await expect(row.getByTestId("effort-meta").innerText()).resolves.toMatch(/0 min of 6 h done \(0%\) · by .* · pace needed 12\.5% a day \(45 min\)/);
        await expect(row.getByTestId("effort-behind").innerText()).resolves.toBe("12.5% a day (45 min) is needed to finish by the deadline, more than the 1% floor. Plan that much, re-plan with Claude, or extend the deadline.");
        await expect(row.getByRole("list", { name: "Update my résumé milestones" }).innerText()).resolves.toMatch(/First draft · 4 h/);
        await noSideways(page, phone);
        expect(errors).toEqual([]);
        expect(outside).toEqual([]);
      } finally { await close(); }
    }, 180_000);

    it("Scenario: A short-term label counts its plans and can become a goal", async () => {
      const { page, errors, outside, goals, plan, close } = await onDevice(phone);
      try {
        await goals();
        await addGoal(page, "label", "Mother's housing", { hours: "20" });
        const labels = page.getByRole("list", { name: "Short-term labels" });
        const row = labels.getByTestId("effort-row").filter({ hasText: "Mother's housing" });
        await expect(row.getByTestId("effort-line").innerText()).resolves.toBe("Today 0 min of 12 min (1%) · not met yet");
        // A plan with the label counts toward it by the label alone.
        await plan();
        await page.getByTestId("goal-strip").getByRole("button", { name: "Plan it: 12 min for Mother's housing" }).click();
        await expect(page.getByTestId("goal-undo").innerText()).resolves.toMatch(/^Planned: 12 min at \d\d:\d\d/);
        await goals();
        await (await mid(row.getByRole("button", { name: "Make it a goal" }))).click();
        await expect(page.getByTestId("effort-msg").innerText()).resolves.toBe("Mother's housing is now a goal; its done minutes stay.");
        await expect(page.getByRole("list", { name: "Goals" }).getByTestId("effort-row").filter({ hasText: "Mother's housing" }).count()).resolves.toBe(1);
        expect(await page.getByRole("list", { name: "Short-term labels" }).count()).toBe(0);
        // Money goals are untouched by the new card.
        await expect(page.getByTestId("goals-in-plan").count()).resolves.toBe(1);
        await shot(page, `op92-label-${dev}`);
        await noSideways(page, phone);
        expect(errors).toEqual([]);
        expect(outside).toEqual([]);
      } finally { await close(); }
    }, 180_000);
  });
}
const top = (page: Page) => page.evaluate(() => window.scrollTo(0, 0));
