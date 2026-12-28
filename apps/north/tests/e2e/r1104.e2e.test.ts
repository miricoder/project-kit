import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

/** Synthetic demo in the Release 1 layout (opened once with ?layout=r1, then remembered like a real device). */
async function start(phone: boolean, width = phone ? 390 : 1280, query = "?layout=r1") {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" } : { viewport: { width, height: 800 }, colorScheme: "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(baseURL() + "/" + query);
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  // Slice 107: Release 1 opens on Today (windows); the classic layout opens on Compass.
  await page.getByTestId(query.includes("layout=r1") ? "view-windows" : "hero-story").waitFor({ timeout: 30_000 });
  await page.addLocatorHandler(page.getByTestId("sync-sheet").getByRole("button", { name: "Not now" }), async (b) => { await b.click(); });
  return { page, errors, close: () => ctx.close() };
}
/** Records in this device's vault, by collection (ids only; the contents stay encrypted). */
const vaultIds = (page: Page) => page.evaluate(() => new Promise<string[]>((ok, fail) => {
  const r = indexedDB.open("north-vault");
  r.onsuccess = () => { const q = r.result.transaction("records").objectStore("records").getAllKeys(); q.onsuccess = () => { ok((q.result as string[]).sort()); r.result.close(); }; q.onerror = () => fail(q.error); };
  r.onerror = () => fail(r.error);
}));
const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const title = (page: Page) => page.locator("header.topbar h1").innerText();

for (const phone of [true, false]) describe(phone ? "phone" : "desktop", () => {
  it("Scenario: Every tab is one tap away and nothing scrolls sideways", async () => {
    const { page, errors, close } = await start(phone, phone ? 320 : 1280);
    if (phone) {
      const bar = page.getByTestId("bar-r1");
      await expect(bar.getByRole("link").allInnerTexts()).resolves.toEqual(["Today", "Timeline", "Money", "Goals", "More"]);
      // The bar fits the screen: five equal slots, none cut off.
      const box = await bar.boundingBox();
      for (const l of await bar.getByRole("link").all()) { const b = (await l.boundingBox())!; expect(b.x).toBeGreaterThanOrEqual(box!.x - 1); expect(b.x + b.width).toBeLessThanOrEqual(box!.x + box!.width + 1); }
      for (const [tab, h] of [["Today", "Today"], ["Timeline", "Timeline"], ["Money", "Money"], ["Goals", "Goals"]] as const) {
        await bar.getByRole("link", { name: tab }).click();
        await expect.poll(() => title(page)).toContain(h);
        await expect.poll(() => bar.getByRole("link", { name: tab }).getAttribute("aria-current")).toBe("page");
        expect(await noSideways(page)).toBe(true);
      }
      expect(await page.getByRole("group", { name: "Plan mode" }).count()).toBe(0);   // the bar replaces Plan's own tabs
      await bar.getByRole("link", { name: "More" }).click();
      const more = page.getByTestId("more-sheet");
      await expect(more.getByRole("button").allInnerTexts().then((t) => t.map((x) => x.split("\n")[0]))).resolves.toEqual(["Trips", "Settings", "Data", "Goals (archive)", "Forecast", "Show me around"]);
      await shot(page, `r1104-more-${phone ? "phone" : "desktop"}`);
      // Slice 121: Trips moved to More; it opens Trips and More stays lit.
      await more.getByTestId("more-trips").click();
      await expect.poll(() => title(page)).toContain("Trips");
      await expect.poll(() => bar.getByRole("link", { name: "More" }).getAttribute("aria-current")).toBe("page");
      await bar.getByRole("link", { name: "More" }).click();
      await more.getByTestId("more-data").click();
      await expect.poll(() => title(page)).toContain("Data");
      await expect.poll(() => bar.getByRole("link", { name: "More" }).getAttribute("aria-current")).toBe("page");
      await expect.poll(() => page.getByTestId("privacy-card").evaluate((e) => { const r = e.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; })).toBe(true);
      expect(await noSideways(page)).toBe(true);
    } else {
      const side = page.getByTestId("nav-r1");
      await expect(side.getByRole("link").allInnerTexts()).resolves.toEqual(["Today", "Timeline", "Money", "Goals", "Trips", "Settings", "Data", "Goals and Forecast"]);
      for (const tab of ["Today", "Timeline", "Money", "Goals", "Trips", "Settings", "Data"]) {
        await side.getByRole("link", { name: tab, exact: true }).click();
        await expect.poll(() => title(page)).toContain(tab);
        expect(await noSideways(page)).toBe(true);
      }
      await page.getByTestId("bar-r1").waitFor({ state: "hidden" });
    }
    // The header buttons live in one ⋯ menu; the status chips sit behind the dot by the title.
    await page.getByTestId("menu-btn").click();
    const menu = page.getByTestId("menu-sheet");
    for (const b of ["Devices", "Lock", "Light theme", "Leave demo"]) await menu.getByRole("button", { name: new RegExp(b) }).first().waitFor();
    await shot(page, `r1104-menu-${phone ? "phone" : "desktop"}`);
    await page.keyboard.press("Escape");
    await page.getByTestId("status-dot").click();
    const st = page.getByTestId("status-sheet");
    await expect.poll(() => st.innerText()).toMatch("Online");
    await expect.poll(() => st.innerText()).toMatch(/AI assistant/);
    await expect.poll(() => st.innerText()).toMatch(/Saved on device/);
    await page.keyboard.press("Escape");
    expect(errors).toEqual([]);
    await close();
  });

  it("Scenario: Go back to the classic layout in one tap without losing data", async () => {
    const { page, errors, close } = await start(phone);
    const before = await vaultIds(page);
    expect(before.length).toBeGreaterThan(20);
    if (phone) { await page.getByTestId("bar-r1").getByRole("link", { name: "More" }).click(); await page.getByTestId("more-sheet").waitFor(); }
    else { await page.getByTestId("menu-btn").click(); }
    await page.getByRole("button", { name: "Use classic layout" }).click();
    const nav = page.locator(phone ? "nav.bottomnav" : "aside nav");
    await nav.getByRole("link", { name: "Compass" }).waitFor();
    await nav.getByRole("link", { name: "Plan" }).waitFor();
    await nav.getByRole("link", { name: "Compass" }).click();   // slice 107: Release 1 opened on Plan, and the switch keeps the page
    await page.getByTestId("status-strip").waitFor();
    expect(await vaultIds(page)).toEqual(before);
    // It is remembered on this device …
    await page.reload();
    await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
    await page.getByRole("button", { name: /^unlock/i }).click();
    await nav.getByRole("link", { name: "Compass" }).waitFor();
    expect(await vaultIds(page)).toEqual(before);
    // … and Settings has the way back.
    await nav.getByRole("link", { name: "Settings" }).click();
    await page.getByTestId("new-layout-card").getByRole("button", { name: "Use the new layout" }).click();
    await page.getByTestId(phone ? "bar-r1" : "nav-r1").waitFor();
    expect(await vaultIds(page)).toEqual(before);
    expect(errors).toEqual([]);
    await close();
  });

  it("Scenario: A classic link opens the classic layout", async () => {
    const { page, errors, close } = await start(phone, undefined, "?classic");
    await page.locator(phone ? "nav.bottomnav" : "aside nav").getByRole("link", { name: "Compass" }).waitFor();
    expect(await page.getByTestId(phone ? "bar-r1" : "nav-r1").count()).toBe(0);
    expect(page.url()).not.toContain("classic");   // the address is cleaned, the choice remembered
    expect(errors).toEqual([]);
    await close();
  });

  it("Scenario: Restore the copy from before Release 1, then undo the restore", async () => {
    const { page, errors, close } = await start(phone);
    // The copy is taken when NORTH unlocks with data on the device (the first open of Release 1).
    await page.getByTestId("menu-btn").click();
    await page.getByTestId("menu-sheet").getByRole("button", { name: /Lock/ }).click();
    await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
    await page.getByRole("button", { name: /^unlock/i }).click();
    await page.getByTestId("view-windows").waitFor();
    const original = await page.getByTestId("workspace-name").innerText();
    const ids = await vaultIds(page);
    // A change made after the copy.
    if (phone) { await page.getByTestId("bar-r1").getByRole("link", { name: "More" }).click(); await page.getByTestId("more-settings").click(); }
    else await page.getByTestId("nav-r1").getByRole("link", { name: "Settings" }).click();
    await page.getByRole("button", { name: "Rename workspace" }).click();
    await page.getByLabel("Workspace name").fill("Renamed after Release 1");
    await page.getByRole("form", { name: "Rename workspace" }).getByRole("button", { name: "Save" }).click();
    await expect.poll(() => page.getByTestId("workspace-name").innerText()).toBe("Renamed after Release 1");
    const card = page.getByTestId("safety-card");
    await expect.poll(() => card.getByTestId("safety-before").innerText()).toMatch(`${ids.length} records`);
    await shot(page, `r1104-safety-${phone ? "phone" : "desktop"}`);
    await card.getByTestId("safety-restore").click();
    await page.getByTestId("safety-confirm").click();
    await expect.poll(() => page.getByTestId("workspace-name").innerText()).toBe(original);
    await expect.poll(() => card.getByTestId("safety-msg").innerText()).toMatch("Restored");
    await expect.poll(() => vaultIds(page)).toEqual(ids);
    // Undo brings back the change made after the copy.
    await card.getByTestId("safety-undo").click();
    await page.getByTestId("safety-confirm").click();
    await expect.poll(() => page.getByTestId("workspace-name").innerText()).toBe("Renamed after Release 1");
    await expect.poll(() => card.getByTestId("safety-msg").innerText()).toMatch("Undone");
    expect(errors).toEqual([]);
    await close();
  });
});
