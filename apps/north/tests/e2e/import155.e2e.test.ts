import { afterAll, describe, expect, it } from "vitest";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "playwright";
import { lockFile, zipFiles } from "@north/storage";
import { demoWorkspace } from "@north/test-fixtures";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const SHOTS = process.env.NORTH_SHOTS;
const PW = "amber-anchor-apple-arrow-aspen-55";

/**
 * Slice 155 (PBI 60, FEAT-DS-001 PBI-5): Import Data Package, from first launch and from Settings → Data storage.
 * The package is made here with NORTH's own export code from synthetic data only.
 */
// A real-shaped package: NORTH's synthetic demo, with a goal renamed so the test can find it, and a key that must never arrive.
const DEMO = demoWorkspace("2027-03-01", "2027-03-01T10:00:00Z");
const PKG = { ...DEMO, demo: false, name: "Synthetic export", cloud: { key: "MUST-NOT-ARRIVE" } as never,
  goals: [{ ...DEMO.goals![0]!, name: "Imported goal: run 5k" }, ...DEMO.goals!.slice(1)] };
const COUNT = Object.entries(PKG).filter(([k, v]) => Array.isArray(v) && !["cloud", "assistant"].includes(k)).reduce((n, [, v]) => n + (v as unknown[]).length, 0);
let dir = "";
async function makePackage(): Promise<{ zip: string; md: string; junk: string }> {
  dir ||= await mkdtemp(join(tmpdir(), "north-imp155-"));
  const at = "2027-03-01T10:00:00Z";
  const files = await Promise.all((["md", "csv", "html"] as const).map(async (ext) => ({
    name: `north-data-20270301-1000.${ext}.html`,
    content: await lockFile({ name: `north-data-20270301-1000.${ext}`, mime: ext === "html" ? "text/html" : ext === "csv" ? "text/csv" : "text/markdown", content: "synthetic" }, PKG as never, PW, at, 100_000),
  })));
  const zip = join(dir, "north-data-20270301-1000.zip"), md = join(dir, files[0]!.name), junk = join(dir, "not-north.html");
  await writeFile(zip, zipFiles(files)); await writeFile(md, files[0]!.content); await writeFile(junk, "<html><body>hello</body></html>");
  return { zip, md, junk };
}

async function context(phone: boolean) {
  const ctx = await (await launch()).newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 860 } });
  ctx.setDefaultTimeout(20_000);
  await ctx.route("**/n/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
  const page = await ctx.newPage();
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.clock.setFixedTime(new Date("2027-03-03T10:20:00"));
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  return { page, errors, close: () => ctx.close() };
}
async function dismissOffer(page: Page) {
  const offer = page.getByTestId("sync-sheet");
  if (await offer.waitFor({ timeout: 3_000 }).then(() => true, () => false)) { await offer.getByRole("button", { name: "Not now" }).click(); await offer.waitFor({ state: "detached" }); }
}
const auditLog = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem("north.data.audit") ?? "[]") as Array<{ action: string; ok: boolean }>).map((e) => `${e.ok ? "" : "✗ "}${e.action}`));
const records = async (page: Page) => Number(/(\d+) records/.exec(await page.getByTestId("dg-stats").innerText())?.[1] ?? NaN);

for (const dev of ["phone", "desktop"] as const) {
  describe(`Import Data Package (slice 155) · ${dev}`, () => {
    it("Scenario: I import my data package into a new workspace and everything comes back", async () => {
      const pkg = await makePackage();
      const { page, errors, close } = await context(dev === "phone");
      try {
        // First launch: "Start from a data package" makes the vault, then opens Settings with the import dialog.
        await page.getByTestId("onboard-import").click();
        const dlg = page.getByTestId("imp-dialog");
        await dlg.waitFor({ timeout: 30_000 });
        await expect.poll(() => page.evaluate(() => location.hash)).toBe("#/settings");
        await expect.poll(() => page.getByTestId("imp-step-1").getAttribute("class")).not.toBe("ok");
        // Not a NORTH file → refused, nothing changes.
        await page.getByTestId("imp-file").setInputFiles(pkg.junk);
        await expect.poll(() => page.getByTestId("imp-err").innerText()).toMatch(/not a NORTH data file/i);
        // The zip, then a wrong password, then the right one.
        await page.getByTestId("imp-file").setInputFiles(pkg.zip);
        await expect.poll(() => page.getByTestId("imp-files").innerText()).toMatch(/md\.html[\s\S]*csv\.html[\s\S]*html\.html/);
        await page.getByTestId("imp-pass").fill("wrong-password-wrong-password");
        await page.getByTestId("imp-unlock").click();
        await expect.poll(() => page.getByTestId("imp-err").innerText(), { timeout: 30_000 }).toMatch(/Wrong password/);
        await page.getByTestId("imp-pass").fill(PW);
        await page.getByTestId("imp-unlock").click();
        await page.getByTestId("imp-preview").waitFor({ timeout: 30_000 });
        expect(Number(await page.getByTestId("imp-total").innerText())).toBe(COUNT);
        await expect.poll(() => page.getByTestId("imp-row-goals").innerText()).toMatch(new RegExp(`Goals\\s+${PKG.goals!.length}\\s+${PKG.goals!.length}\\s+0\\s+0`, "i"));
        await expect.poll(() => page.getByTestId("imp-step-3").getAttribute("class")).toBe("ok");
        expect(await page.getByTestId("imp-mode-merge").count()).toBe(0);     // a new workspace has nothing to merge with
        expect(await page.getByTestId("imp-pass").count()).toBe(0);           // the export password field is gone; it is never kept
        await page.getByTestId("imp-go").isDisabled().then((d) => expect(d).toBe(true));
        await page.getByTestId("imp-auth").fill(PASSPHRASE);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/import155-${dev}.png` });
        await page.getByTestId("imp-go").click();
        await expect.poll(() => page.getByTestId("imp-done").innerText()).toMatch(/Imported/);
        await expect.poll(() => page.getByTestId("imp-step-4").getAttribute("class")).toBe("ok");
        await page.getByTestId("imp-close").click();
        await dismissOffer(page);
        // The graph reflects the data, the audit log has the line, and the tabs show it.
        await expect.poll(() => records(page)).toBe(COUNT);
        await expect.poll(() => auditLog(page)).toContain("Imported a data package");
        expect(await auditLog(page)).toContain("✗ Import: could not unlock the package");
        await page.evaluate(() => { location.hash = "#/goals"; });
        await expect.poll(() => page.locator("main").innerText()).toMatch(/Imported goal: run 5k/);
        expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("MUST-NOT-ARRIVE");
        expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(PW);
        expect(errors).toEqual([]);
      } finally { await close(); }
    }, 180_000);

    it("Scenario: Replace needs REPLACE and my passphrase, and Undo puts my data back", async () => {
      const pkg = await makePackage();
      const { page, errors, close } = await context(dev === "phone");
      try {
        await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
        await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
        await dismissOffer(page);
        await page.evaluate(() => { location.hash = "#/settings"; });
        await page.getByTestId("data-graph").waitFor();
        const before = await records(page);
        expect(before).toBeGreaterThan(10);
        const open = page.locator(".dg-kill").getByTestId("imp-open");
        await open.evaluate((e) => e.scrollIntoView({ block: "center" }));
        await open.click();
        await page.getByTestId("imp-file").setInputFiles(pkg.md);           // one locked file is enough
        await page.getByTestId("imp-pass").fill(PW);
        await page.getByTestId("imp-unlock").click();
        await page.getByTestId("imp-preview").waitFor({ timeout: 30_000 });
        // This workspace has data: merge is the default, replace is a choice.
        expect(await page.getByTestId("imp-mode-merge").isChecked()).toBe(true);
        await page.getByTestId("imp-mode-replace").check();
        await page.getByTestId("imp-auth").fill(PASSPHRASE);
        expect(await page.getByTestId("imp-go").isDisabled()).toBe(true);    // REPLACE not typed yet
        await page.getByTestId("imp-type").fill("replace");
        await page.getByTestId("imp-auth").fill("not my passphrase");
        await page.getByTestId("imp-go").click();
        await expect.poll(() => page.getByTestId("imp-err").innerText()).toMatch(/not your NORTH passphrase/);
        await page.getByTestId("imp-auth").fill(PASSPHRASE);
        await page.getByTestId("imp-go").click();
        await expect.poll(() => page.getByTestId("imp-done").innerText()).toMatch(/Imported/);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/import155-done-${dev}.png` });
        await expect.poll(() => records(page)).toBe(COUNT);
        await page.getByTestId("imp-undo").click();
        await expect.poll(() => page.getByTestId("imp-done").innerText()).toMatch(/undone/);
        await expect.poll(() => records(page)).toBe(before);
        await page.getByTestId("imp-close").click();
        await expect.poll(() => auditLog(page)).toEqual(expect.arrayContaining(["Undid the import", "Imported a data package", "✗ Import: wrong passphrase"]));
        expect(errors).toEqual([]);
      } finally { await close(); }
    }, 180_000);
  });
}
