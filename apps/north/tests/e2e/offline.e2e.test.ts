import { afterAll, describe, expect, it } from "vitest";
import { baseURL, closeBrowser, launch, loadDemo, pageErrors, unlock, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

describe("offline encrypted store", () => {
  it("Scenario: Edit offline and restart", async () => {
    const b = await launch();
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); ctx.setDefaultTimeout(20_000);
    let page = await ctx.newPage();
    await page.goto(baseURL() + "/");
    await loadDemo(page);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 20_000 });
    await page.getByTestId("status-strip").getByText(/Saved on device/).waitFor();
    await page.reload(); await unlock(page); // now controlled by the service worker
    const before = await page.getByTestId("primary-total-today").innerText();
    await ctx.setOffline(true);
    await page.getByRole("button", { name: "Quick add" }).last().click();
    const form = page.getByRole("form", { name: /add expense/i });
    await form.getByLabel("Amount (USD)").fill("123.45");
    await form.getByLabel("Payee").fill("Offline Synthetic Diner");
    await form.getByRole("button", { name: /add expense/i }).click();
    await page.getByTestId("status-strip").getByText(/1 change queued/).waitFor();
    await page.close();                                   // restart while still offline
    page = await ctx.newPage();
    await page.goto(baseURL() + "/");
    await unlock(page);
    await expect(page.getByTestId("status-strip").innerText()).resolves.toMatch(/Offline/);
    await expect(page.getByTestId("status-strip").innerText()).resolves.toMatch(/1 change queued/);
    const after = await page.getByTestId("primary-total-today").innerText();
    expect(after).not.toBe(before);                       // forecast recalculated offline
    await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Compass" }).click();   // money records live in Compass → Money (slice 93)
    await page.getByTestId("money-hub").getByText("Offline Synthetic Diner").waitFor();
    expect(pageErrors(page)).toEqual([]);
    await ctx.close();
  });

  it("Scenario: Encrypt the web offline store", async () => {
    const b = await launch();
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }); ctx.setDefaultTimeout(20_000);
    const page = await ctx.newPage();
    await page.goto(baseURL() + "/");
    await loadDemo(page);
    await page.getByTestId("status-strip").getByText(/Saved on device/).waitFor();
    const raw = await page.evaluate(async () => {
      const dbs = await indexedDB.databases();
      const out: unknown[] = [];
      for (const { name } of dbs) {
        const db = await new Promise<IDBDatabase>((ok, fail) => { const r = indexedDB.open(name!); r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
        for (const store of Array.from(db.objectStoreNames)) {
          out.push(await new Promise((ok) => { const r = db.transaction(store).objectStore(store).getAll(); r.onsuccess = () => ok(r.result); }));
        }
        db.close();
      }
      return JSON.stringify(out);
    });
    expect(raw.length).toBeGreaterThan(1000);
    for (const plain of ["Cafe Synthetic", "Synthetic Market", "Demo Checking", "Synthport", "amountMinor", "payee"]) expect(raw).not.toContain(plain);
    const ls = await page.evaluate(() => JSON.stringify(Object.entries(localStorage)));
    expect(ls).not.toMatch(/key|token|session|passphrase|correct horse|Cafe/i);
    // locking drops the key: nothing is readable until the passphrase is entered again
    await page.getByRole("button", { name: /lock/i }).click();
    await page.getByLabel("Local passphrase", { exact: true }).waitFor();
    await expect(page.getByText("Cafe Synthetic").count()).resolves.toBe(0);
    await page.getByLabel("Local passphrase", { exact: true }).fill("not the passphrase");
    await page.getByRole("button", { name: /unlock/i }).click();
    await page.getByRole("alert").getByText(/did not unlock/i).waitFor();
    await unlock(page);
    expect(pageErrors(page).filter((e) => !/OperationError/.test(e))).toEqual([]);
    await ctx.close();
  });

  it("Scenario: Keep sync off until the owner enrolls a device", async () => {
    const b = await launch();
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }); ctx.setDefaultTimeout(20_000);
    const page = await ctx.newPage();
    const external: string[] = [];
    page.on("request", (r) => { const u = new URL(r.url()); if (u.origin !== new URL(baseURL()).origin || /\/v1\//.test(u.pathname)) external.push(r.url()); });
    await page.goto(baseURL() + "/");
    await loadDemo(page);
    await page.getByRole("button", { name: "Quick add" }).first().click();
    const form = page.getByRole("form", { name: /add expense/i });
    await form.getByLabel("Amount (USD)").fill("9.99");
    await form.getByRole("button", { name: /add expense/i }).click();
    await page.getByTestId("status-strip").getByText(/change.* queued/).waitFor();
    await page.waitForTimeout(500);
    expect(external).toEqual([]);
    const status = await page.getByTestId("status-strip").innerText();
    expect(status).toMatch(/Local only/);
    expect(status).not.toMatch(/Sync pending|Syncing/);
    await ctx.close();
  });

  it("clears every reachable local store when the owner wipes this device (wipe scenario, local half)", async () => {
    const b = await launch();
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }); ctx.setDefaultTimeout(20_000);
    const page = await ctx.newPage();
    await page.goto(baseURL() + "/");
    await loadDemo(page);
    await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Settings" }).click();
    await page.getByRole("button", { name: "Clear data…" }).click();
    const dlg = page.getByRole("dialog", { name: /clear north data/i });
    await dlg.getByLabel(/Everything on this device, including plans/).check();
    await dlg.getByLabel("Type DELETE to confirm").fill("DELETE");
    await dlg.getByRole("button", { name: "Erase everything" }).click();
    await page.getByLabel("Repeat passphrase").waitFor();
    const dbs = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
    expect(dbs).not.toContain("north-vault");
    expect(dbs).not.toContain("north");
    await ctx.close();
  });

  it("lets the owner leave the demo, and start over from the lock screen", async () => {
    const b = await launch();
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); ctx.setDefaultTimeout(20_000);
    const page = await ctx.newPage();
    await page.goto(baseURL() + "/");
    await loadDemo(page);
    // leave the synthetic demo for an empty workspace, keeping the same passphrase
    await page.getByRole("button", { name: "Leave demo" }).click();
    const leave = page.getByRole("dialog", { name: /leave the demo/i });
    await leave.getByRole("button", { name: /start my own workspace/i }).click();
    await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Compass" }).click();
    await page.getByTestId("money-summary").getByText(/0 transactions · 0 commitments/).waitFor();
    await expect(page.getByText(/Demo data \(synthetic\)/).count()).resolves.toBe(0);
    // lock, then start over without knowing the passphrase
    await page.getByRole("button", { name: /lock/i }).click();
    await page.getByRole("button", { name: /start over on this device/i }).click();
    const over = page.getByRole("dialog", { name: /start over/i });
    await expect(over.getByRole("button", { name: /erase and start over/i }).isDisabled()).resolves.toBe(true);
    await over.getByLabel("Type DELETE to confirm").fill("DELETE");
    await over.getByRole("button", { name: /erase and start over/i }).click();
    await page.getByLabel("Repeat passphrase").waitFor();                     // back to first-run setup
    const dbs = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
    expect(dbs).not.toContain("north-vault");
    await page.getByLabel("Local passphrase", { exact: true }).fill("a different passphrase");
    await page.getByLabel("Repeat passphrase").fill("a different passphrase");
    await page.getByRole("button", { name: /start an empty workspace/i }).click();
    await page.getByTestId("view-today").waitFor();
    await ctx.close();
  });
});
