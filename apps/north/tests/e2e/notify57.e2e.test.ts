import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };

/** Phone- or desktop-sized demo workspace on Plan → Windows at Wednesday 3 March 2027, 15:10. */
async function onDevice(phone: boolean) {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e))); (page as unknown as { errors: string[] }).errors = errors;
  await page.clock.install({ time: new Date("2027-03-03T15:10:00") });
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  await (phone ? page.locator(".bottomnav").getByRole("link", { name: "Plan" }) : page.getByRole("link", { name: "Plan", exact: true }).first()).click();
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

const SHOTS = process.env.NORTH_SHOTS;
const tick = async (page: Page, min: number) => { await page.clock.runFor(min * 60_000); await page.waitForTimeout(250); };
/** What tapping a notification does: NORTH opens at its route (from any screen). */
const tapNotification = async (page: Page, route: string) => { await page.evaluate((r) => { location.hash = r; }, route); };
const go = async (page: Page, r: string) => { await page.evaluate((h) => { location.hash = h; }, `#/${r}`); };

async function fromNotification(phone: boolean) {
  const { page, close } = await onDevice(phone);
  const errors = (page as unknown as { errors: string[] }).errors;
  await startHour(page);                                         // Wed 3 Mar 15:10–16:10
  await addPlan(page, "Report 15:10-15:40");
  await addPlan(page, "Email the printer");
  await addPlan(page, "Call the bank");
  const row = page.getByTestId("window-row").filter({ hasText: "15:10–16:10" });
  const wid = (await row.getAttribute("data-window-id"))!;
  const pid = (await row.locator("[data-plan-id]").filter({ hasText: "Call the bank" }).getAttribute("data-plan-id"))!;

  // From Today, tapping the window's reminder opens Plan → Windows with that window's quick update.
  await go(page, "today");
  await tapNotification(page, `#/plan?open=window:${wid}`);
  const qu = page.getByTestId("quick-update");
  await qu.waitFor();
  expect(await qu.getByTestId("qu-when").textContent()).toBe("Wed Mar 3 · 15:10–16:10");
  expect(await qu.getByTestId("qu-plan").count()).toBe(3);
  await expect.poll(() => page.evaluate(() => location.hash)).toBe("#/plan");   // nothing left in the address
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/s58-${phone ? "phone" : "desktop"}-card.png` });
  const card = (t: string) => qu.getByTestId("qu-plan").filter({ hasText: t });
  // Done.
  await card("Report").getByTestId("qu-done").click();
  await expect.poll(() => qu.getByTestId("qu-msg").textContent()).toBe("Report: done.");
  expect(await card("Report").textContent()).toContain("✓ Done");
  // In progress, finished in 30 min: by 15:40.
  await card("Email the printer").getByTestId("qu-progress").click();
  await card("Email the printer").getByRole("button", { name: "30 min", exact: true }).click();
  await expect.poll(() => qu.getByTestId("qu-msg").textContent()).toBe("Email the printer: in progress, finish by 15:40.");
  expect(await card("Email the printer").textContent()).toContain("In progress · by 15:40");
  // Postpone to tomorrow 09:00: it leaves this window.
  await card("Call the bank").getByTestId("qu-postpone").click();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/s58-${phone ? "phone" : "desktop"}-postpone.png` });
  await card("Call the bank").getByTestId("qu-to-tomorrow").click();
  await expect.poll(() => qu.getByTestId("qu-msg").textContent()).toBe("Call the bank: moved to Mar 4 09:00.");
  expect(await qu.getByTestId("qu-plan").count()).toBe(2);
  await qu.getByTestId("qu-close").click();
  await expect.poll(() => row.textContent()).toContain("1/2 done");

  // A plan's own reminder opens just that plan, on its day, also while NORTH is already on Plan.
  await tapNotification(page, `#/plan?open=plan:${pid}`);
  await qu.waitFor();
  expect(await qu.getByTestId("qu-plan").allTextContents()).toEqual([expect.stringContaining("Call the bank")]);
  await expect.poll(() => page.getByTestId("windows-date").textContent()).toMatch(/Thu Mar 4/);
  await qu.getByTestId("qu-close").click();

  // Tapped while NORTH is open in the background: the service worker's message alone opens it.
  await go(page, "today");
  await page.evaluate((r) => navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "north-open", route: r } })), `#/plan?open=window:${wid}`);
  await qu.waitFor();
  expect(await qu.getByTestId("qu-when").textContent()).toBe("Wed Mar 3 · 15:10–16:10");
  await qu.getByTestId("qu-close").click();
  // A message with anything else is ignored.
  await go(page, "today");
  await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "north-open", route: "javascript:alert(1)" } })));
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => location.hash)).toBe("#/today");

  // Once the window has ended, its reminder opens the close-out straight away.
  await page.getByRole("button", { name: "Previous day" }).click().catch(() => undefined);
  await tick(page, 62);
  await go(page, "today");
  await tapNotification(page, `#/plan?open=window:${wid}`);
  await expect.poll(() => page.getByTestId("closeout").count()).toBe(1);
  expect(await page.getByRole("dialog").textContent()).toContain("Close out: Window 1");
  await page.keyboard.press("Escape");
  // And the "ended" card says which window, with its day, and can show it.
  await expect.poll(() => page.getByTestId("ended-when").textContent()).toBe("Window 1 · 15:10 · Wed Mar 3 · 15:10–16:10");
  await page.getByTestId("ended-show").click();
  await expect.poll(() => page.getByTestId("windows-date").textContent()).toMatch(/Wed Mar 3/);
  expect(errors).toEqual([]);
  await close();
}

describe("slices 57–58: notifications open their window or plan, with a quick update", () => {
  it("Scenario: A window's notification names it and opens it (phone)", async () => { await fromNotification(true); });
  it("Scenario: Mark a plan done, in progress with a finish time, or postpone it (desktop)", async () => { await fromNotification(false); });
});
