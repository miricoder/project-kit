import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, newMoney, PASSPHRASE } from "./helpers.ts";
import { allDemos } from "../../apps/web/src/tour/steps.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

/** An EMPTY workspace of "your own" in the Release 1 layout, with one plan of yours, so we can see the walkthrough never touches it. */
async function start(phone: boolean) {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  await newMoney(ctx); // slice 140: the walkthrough shows the Money page the owner sees by default
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.clock.setFixedTime(new Date("2027-03-03T11:00:00"));
  await page.goto(baseURL() + "/?layout=r1");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: "Start an empty workspace" }).click();
  await page.getByTestId("view-windows").waitFor({ timeout: 30_000 });
  await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });
  return { page, errors, close: () => ctx.close() };
}
const vaultIds = (page: Page) => page.evaluate(() => new Promise<string[]>((ok, fail) => {
  const r = indexedDB.open("north-vault");
  r.onsuccess = () => { const q = r.result.transaction("records").objectStore("records").getAllKeys(); q.onsuccess = () => { ok((q.result as string[]).sort()); r.result.close(); }; q.onerror = () => fail(q.error); };
  r.onerror = () => fail(r.error);
}));
const openList = async (page: Page, phone: boolean, via: "menu" | "more" | "settings") => {
  if (via === "menu") { await page.getByTestId("menu-btn").click(); await page.getByTestId("menu-tour").click(); }
  else if (via === "more") { await page.getByTestId("bar-r1").getByRole("link", { name: "More" }).click(); await page.getByTestId("more-tour").click(); }
  else { if (phone) { await page.getByTestId("bar-r1").getByRole("link", { name: "More" }).click(); await page.getByTestId("more-settings").click(); } else await page.getByTestId("nav-r1").getByRole("link", { name: "Settings" }).click(); await page.getByTestId("tour-settings-open").click(); }
  await page.getByTestId("tour-list").waitFor();
};

for (const phone of [true, false]) describe(phone ? "phone" : "desktop", () => {
  it("Scenario: Every step of every demo lights up its part of the app", async () => {
    const { page, errors, close } = await start(phone);
    await openList(page, phone, phone ? "more" : "menu");
    const demos = allDemos();
    expect(await page.getByTestId("tour-demo").count()).toBe(demos.length);
    await page.getByTestId("tour-demo").first().click();
    for (const [d, demo] of demos.entries()) {
      for (const [n, step] of demo.steps.entries()) {
        const card = page.getByTestId("tour-card");
        await expect.poll(() => card.getAttribute("data-step")).toBe(step.id);
        await expect.poll(() => card.getAttribute("data-found"), { timeout: 8000, message: `${demo.id} / ${step.id}: its part of the screen is missing` }).toBe("yes");
        expect(await page.getByTestId("tour-progress").innerText()).toBe(`${demo.title} · step ${n + 1} of ${demo.steps.length}`);
        // The lit part is on screen and the card never covers it.
        const hole = (await page.getByTestId("tour-hole").boundingBox())!, box = (await card.boundingBox())!;
        expect(hole.height).toBeGreaterThan(0);
        expect(hole.y + hole.height > box.y && box.y + box.height > hole.y && hole.x + hole.width > box.x && box.x + box.width > hole.x, `${step.id}: the card covers the lit part`).toBe(false);
        if (n === 0 || demo.id === "new") await shot(page, `tour109-${phone ? "phone" : "desktop"}-${step.id}`);
        if (n < demo.steps.length - 1) await page.getByTestId("tour-next").click();
      }
      if (d < demos.length - 1) await page.getByTestId("tour-next-demo").click();
    }
    await page.getByTestId("tour-done").click();
    await page.getByTestId("tour").waitFor({ state: "detached" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    expect(errors).toEqual([]);
    await close();
  });

  it("Scenario: The walkthrough never touches my own data and puts me back where I was", async () => {
    const { page, errors, close } = await start(phone);
    // Something of my own: a plan on Today.
    if (phone) await page.getByTestId("bar-r1").getByRole("link", { name: "Money" }).click(); else await page.getByTestId("nav-r1").getByRole("link", { name: "Money" }).click();
    await page.getByTestId("money-view").waitFor();
    const before = await vaultIds(page);
    await openList(page, phone, "menu");
    await page.getByTestId("tour-demo").filter({ hasText: "Plan a day" }).click();
    await page.getByTestId("tour-band").waitFor();
    // The sample day shows: its window and plans, which are not mine.
    await expect.poll(() => page.getByTestId("tour-card").getAttribute("data-found")).toBe("yes");
    expect(await page.locator('[data-title="Build portfolio site"]').count()).toBeGreaterThan(0);
    // Try it: tick a plan in the lit part … it changes the sample only.
    for (let n = 0; n < 4; n++) await page.getByTestId("tour-next").click();
    await expect.poll(() => page.getByTestId("tour-card").getAttribute("data-step")).toBe("day-plan");
    await expect.poll(() => page.getByTestId("tour-card").getAttribute("data-found")).toBe("yes");
    await page.waitForTimeout(300);   // the light settles on the plan after it scrolls into view
    const tick = page.locator('[data-plan-id="tour-p4"]').getByRole("checkbox").first();
    await tick.check();
    expect(await tick.isChecked()).toBe(true);
    // Steps list jumps; Back goes back; Play moves on by itself.
    await page.getByTestId("tour-steps").click();
    await page.getByTestId("tour-step-list").getByRole("button", { name: /A rest from/ }).click();
    await expect.poll(() => page.getByTestId("tour-card").getAttribute("data-step")).toBe("day-rest");
    await page.getByTestId("tour-back").click();
    await expect.poll(() => page.getByTestId("tour-card").getAttribute("data-step")).toBe("day-cost");
    // On a computer the keys work too: → next, ← back.
    if (!phone) {
      await page.keyboard.press("ArrowRight");
      await expect.poll(() => page.getByTestId("tour-card").getAttribute("data-step")).toBe("day-rest");
      await page.keyboard.press("ArrowLeft");
      await expect.poll(() => page.getByTestId("tour-card").getAttribute("data-step")).toBe("day-cost");
    }
    await page.getByTestId("tour-exit").click();
    await page.getByTestId("tour").waitFor({ state: "detached" });
    // Back on Money with my own (empty) data, exactly as stored before.
    await page.getByTestId("money-view").waitFor();
    expect(await page.locator('[data-title="Build portfolio site"]').count()).toBe(0);
    expect(await vaultIds(page)).toEqual(before);
    await page.waitForTimeout(1500);
    expect(await vaultIds(page)).toEqual(before);
    // It remembers where I stopped, and offers to resume.
    await openList(page, phone, "settings");
    expect(await page.getByTestId("tour-resume").innerText()).toMatch(/Resume “Plan a day” · step 7 of 8/);
    await shot(page, `tour109-list-${phone ? "phone" : "desktop"}`);
    expect(errors).toEqual([]);
    await close();
  });
});
