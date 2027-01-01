import { afterAll, describe, expect, it } from "vitest";
import type { Locator, Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

const mid = async (l: Locator) => { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return l; };
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

/** Slice 161 (from slice 114's helpers). Phone- or desktop-sized synthetic demo on Plan → Windows at Wednesday 3 March 2027, 15:10. */
async function onDevice(phone: boolean) {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.clock.install({ time: new Date("2027-03-03T15:10:00") });
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
  await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });
  await toWindows(page, phone);
  return { page, errors, close: () => ctx.close() };
}
async function toWindows(page: Page, phone: boolean) {
  await (phone ? page.locator(".bottomnav").getByRole("link", { name: "Plan" }) : page.getByRole("link", { name: "Plan", exact: true }).first()).click();
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
  await page.getByTestId("view-windows").waitFor();
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
}
const top = (page: Page) => page.evaluate(() => window.scrollTo(0, 0));
const addPlan = async (page: Page, text: string) => {
  const f = page.getByRole("form", { name: "Add a plan" });
  await (await mid(f.getByLabel("New plan"))).fill(text);
  await f.getByRole("button", { name: "Add", exact: true }).click();
};
/** A window from 15:00 to 16:00 with one plan. */
async function meetingWindow(page: Page, text: string) {
  await page.getByTestId("start-window").click();
  const st = page.getByTestId("start-sheet");
  await st.getByTestId("start-time").fill("15:00");
  await st.getByRole("button", { name: "1 h", exact: true }).click();
  await st.getByTestId("start-go").click();
  await addPlan(page, text);
  await top(page);
}
const row = (page: Page, text: string) => page.getByTestId("win-plan").filter({ has: page.locator(".win-plan-main", { hasText: text }) });
async function addCost(page: Page, plan: string, what: string, amount: string, status: "spent" | "planned") {
  const q = page.getByTestId("costs-quick");
  if (!(await q.isVisible())) await (await mid(row(page, plan).getByTestId("row-cost"))).click();
  await q.getByTestId(status === "spent" ? "cost-spent" : "cost-planned").click();
  await q.getByTestId("cost-what").fill(what);
  await q.getByTestId("cost-amount").fill(amount);
  await q.getByTestId("cost-save").click();
}
const closeCosts = async (page: Page) => { if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape"); await top(page); };
const flat = (t: string) => t.replace(/\s+/g, " ").trim();

/**
 * Slice 161 (owner 2027-01-01): rent added as a plan cost was never asked how often it comes back or who it is paid to,
 * so Money could not count it. A cost now asks "How often does this cost come back?" (Once by default) and, when it
 * repeats, "Paid to"; it becomes a bill in Money from the next due day. A cost added as Once can be made to repeat later.
 * Synthetic demo only.
 */
for (const device of ["phone", "desktop"] as const) {
  describe(device, () => {
    it("Scenario: A plan cost asks how often it comes back and who it is paid to, and a repeating one becomes a bill in Money", async () => {
      const phone = device === "phone";
      const { page, errors, close } = await onDevice(phone);
      try {
        await meetingWindow(page, "Pay the rent");
        const q = page.getByTestId("costs-quick");
        await (await mid(row(page, "Pay the rent").getByTestId("row-cost"))).click();
        await q.getByTestId("cost-spent").click();
        await q.getByTestId("cost-what").fill("Rent");
        await q.getByTestId("cost-amount").fill("1918.72");
        // Asked, with Once chosen until I say otherwise.
        const ask = q.getByTestId("cost-repeats");
        await expect(ask.locator("legend").innerText()).resolves.toBe("How often does this cost come back?");
        await expect(ask.getByTestId("cost-repeats-once").getAttribute("aria-pressed")).resolves.toBe("true");
        await ask.getByTestId("cost-repeats-monthly").click();
        await ask.getByTestId("cost-repeats-to").fill("Landlord");
        await expect(ask.innerText().then(flat)).resolves.toContain("Money will count it as a bill on the 3rd of each month, from the next one");
        if (SHOTS) await q.screenshot({ path: `${SHOTS}/cost161-ask-${device}.png` });
        await q.getByTestId("cost-save").click();
        const rent = q.getByTestId("cost-row").filter({ hasText: "Rent" });
        await expect(rent.getByTestId("cost-repeat").innerText()).resolves.toBe("Repeats monthly · to Landlord");

        // A one-off added first can be made to repeat later; once it repeats, the sheet says where to change it.
        await q.getByTestId("cost-what").fill("Gym");
        await q.getByTestId("cost-amount").fill("40");
        await q.getByTestId("cost-save").click();
        const gym = q.getByTestId("cost-row").filter({ hasText: "Gym" });
        await expect(gym.getByTestId("cost-repeat").count()).resolves.toBe(0);
        await gym.getByTestId("cost-edit").click();
        await q.getByTestId("cost-edit-repeats-weekly").click();
        await q.getByTestId("cost-edit-save").click();
        await expect(gym.getByTestId("cost-repeat").innerText()).resolves.toBe("Repeats weekly");
        await rent.getByTestId("cost-edit").click();
        await expect(q.getByTestId("cost-edit-bill").innerText()).resolves.toContain("Repeats monthly");
        await q.getByRole("button", { name: "Cancel" }).click();
        await closeCosts(page);

        // Money now has both as bills.
        await (phone ? page.locator(".bottomnav").getByRole("link", { name: "Compass" }) : page.getByRole("link", { name: "Compass", exact: true }).first()).click();
        await page.getByTestId("money-hub").getByRole("tab", { name: "Commitments" }).click();
        const com = page.getByRole("region", { name: /recurring commitments/i });
        await expect(com.innerText().then(flat)).resolves.toMatch(/Rent → Landlord.*1,918\.72/);
        await expect(com.innerText().then(flat)).resolves.toMatch(/Gym.*40\.00/);
        if (SHOTS) await com.screenshot({ path: `${SHOTS}/cost161-money-${device}.png` });
        expect(errors).toEqual([]);
      } finally { await close(); }
    });
  });
}
