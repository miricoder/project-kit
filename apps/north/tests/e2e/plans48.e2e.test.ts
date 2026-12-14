import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE, pageErrors } from "./helpers.ts";

afterAll(closeBrowser);

const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };

/** Phone-sized demo workspace on Plan → Windows at Wednesday 3 March 2027, 15:10. */
async function onPhone(blockWorker = false) {
  const ctx = await (await launch()).newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark", ...(blockWorker ? { serviceWorkers: "block" as const } : {}) });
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

const WORD = "2minsRuledesign_plan-improvements_for_the_windows_tab_and_the_clock_in_flow";
/** Text that runs past the phone's right edge, named by where it is (empty when everything fits). */
const overflow = (page: Page) => page.evaluate(() => {
  const out: string[] = [];
  if (document.documentElement.scrollWidth > 390) out.push(`page ${document.documentElement.scrollWidth}`);
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const r = document.createRange(); r.selectNodeContents(n); const b = r.getBoundingClientRect();
    // What shows: clipped by any parent that hides overflow (a chip ending in "…").
    let right = b.right;
    for (let a = n.parentElement; a; a = a.parentElement) if (getComputedStyle(a).overflowX !== "visible") right = Math.min(right, a.getBoundingClientRect().right);
    if (b.width && right > 391) out.push(`${n.parentElement?.tagName.toLowerCase()}.${String(n.parentElement?.className)} [${n.parentElement?.closest("[data-testid]")?.getAttribute("data-testid")}] "${(n.textContent ?? "").slice(0, 30)}"`);
  }
  return out.slice(0, 6);
});

describe("Several plans at once, long words and updates (slice 48)", () => {
  it("Scenario: Long words never widen the page", async () => {
    const { page, close } = await onPhone();
    await addPlan(page, `${WORD}_waiting later`);
    await startHour(page);
    for (const t of ["Close out Important decisions - check the plans !high", WORD, "Email the printer", `${WORD}_second`]) await addPlan(page, t);
    await (await mid(page.getByTestId("win-plan").getByRole("button", { name: `Clock in to ${WORD}`, exact: true }))).click();
    await (await mid(page.getByTestId("win-plan").getByRole("button", { name: "Clock in to Email the printer" }))).click();
    await top(page);
    await expect(page.getByTestId("win-clock").innerText()).resolves.toMatch(/on 2 plans/);
    expect(await overflow(page)).toEqual([]);
    for (const tab of ["Timeline", "Windows"]) {
      await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: tab }).click();
      await page.waitForTimeout(300);
      expect(await overflow(page)).toEqual([]);
    }
    expect(pageErrors(page)).toEqual([]);
    await close();
  });

  it("Scenario: A new version reaches the Home Screen app", async () => {
    // The offline worker is blocked here only so the test can stand in for the server's version file.
    const { page, close } = await onPhone(true);
    await expect(page.getByText("A new version of NORTH is ready.").count()).resolves.toBe(0);
    // A newer build goes live while NORTH stays open; coming back to the screen finds it.
    await page.route("**/version.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ build: "newer" }) }));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.getByText("A new version of NORTH is ready.").waitFor();
    await expect(page.getByRole("button", { name: "Reload to update" }).count()).resolves.toBe(1);
    expect(pageErrors(page)).toEqual([]);
    await close();
  });
});
