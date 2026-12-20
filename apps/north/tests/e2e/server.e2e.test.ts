import { afterAll, describe, expect, it } from "vitest";
import { inject } from "vitest";
import type { BrowserContext, Page } from "playwright";
import { closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);
const apiURL = () => inject("apiURL");
const TOKEN = () => inject("ownerToken");

async function device(width = 1280): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await (await launch()).newContext({ viewport: { width, height: 900 } }); ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  await page.goto(apiURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /start an empty workspace/i }).click();
  await page.getByTestId("view-today").waitFor();
  return { ctx, page };
}
const nav = (page: Page, to: string) => page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: to }).click();
const serverCard = (page: Page) => page.getByRole("region", { name: /private server/i });
async function signIn(page: Page, token = TOKEN()) {
  await nav(page, "Settings");
  await serverCard(page).getByLabel("Enrollment token").fill(token);
  await serverCard(page).getByRole("button", { name: /^sign in$/i }).click();
}
async function link(page: Page, choice: "server" | "merge" = "server") {
  await signIn(page);
  await serverCard(page).getByText(/connected to/i).waitFor();
  await serverCard(page).getByRole("button", { name: /link this device/i }).click();
  const dlg = page.getByRole("dialog", { name: /link this device/i });
  if (await dlg.isVisible().catch(() => false) || await dlg.waitFor({ timeout: 3000 }).then(() => true, () => false))
    await dlg.getByRole("button", { name: choice === "server" ? /use the server's copy/i : /merge/i }).click();
  await serverCard(page).getByText(/sync on/i).waitFor();
}
async function syncNow(page: Page) {
  await nav(page, "Settings");
  const card = page.locator("section[data-syncs]");
  const before = Number(await card.getAttribute("data-syncs"));
  await serverCard(page).getByRole("button", { name: /sync now/i }).click();
  await page.waitForFunction((n) => Number(document.querySelector("section[data-syncs]")?.getAttribute("data-syncs")) > n, before);
  await serverCard(page).getByText(/last synced/i).waitFor();
}
async function addExpense(page: Page, payee: string, amount: string) {
  await page.getByRole("button", { name: "Quick add" }).last().click();
  const form = page.getByRole("form", { name: /add expense/i });
  await form.getByLabel("Amount (USD)").fill(amount);
  await form.getByLabel("Payee").fill(payee);
  await form.getByRole("button", { name: /add expense/i }).click();
}
const serverPull = (page: Page) => page.evaluate(async () => (await fetch("/v1/sync/pull?cursor=0&limit=500", { credentials: "same-origin" })).text());

describe("connected to the private server", () => {
  it("Scenario: Sign in to the private server from the app", async () => {
    const { ctx, page } = await device();
    await signIn(page, "definitely-not-the-owner-token-000");
    await serverCard(page).getByRole("alert").getByText(/not accepted/i).waitFor();
    await signIn(page);
    await serverCard(page).getByText(/connected to localhost/i).waitFor();
    const stored = await page.evaluate(() => JSON.stringify({ ls: Object.entries(localStorage), ss: Object.entries(sessionStorage), cookie: document.cookie }));
    expect(stored).not.toContain(TOKEN());
    expect(stored).not.toMatch(/north_session|csrf/i);
    await ctx.close();
  });

  it("Scenario: Link a second device and sync both ways", async () => {
    const phone = await device(390);
    await link(phone.page);
    await addExpense(phone.page, "Phone Synthetic Lunch", "42.50");
    await syncNow(phone.page);
    const laptop = await device();
    await link(laptop.page, "server");
    await nav(laptop.page, "Compass");   // records live in Compass → Money (slice 93); sync is in Settings (slice 90)
    await laptop.page.getByText("Phone Synthetic Lunch").first().waitFor();
    await addExpense(laptop.page, "Laptop Synthetic Taxi", "18.00");
    await syncNow(laptop.page);
    await syncNow(phone.page);
    await nav(phone.page, "Compass");
    await phone.page.getByText("Laptop Synthetic Taxi").first().waitFor();
    await phone.ctx.close(); await laptop.ctx.close();
  });

  it("Scenario: Upload offline edits after reconnecting", async () => {
    const { ctx, page } = await device();
    await link(page, "server");
    await ctx.setOffline(true);
    await addExpense(page, "Offline Synthetic Snack", "3.75");
    await page.getByTestId("status-strip").getByText(/1 change waiting/).waitFor();
    await ctx.setOffline(false);
    await syncNow(page);
    await expect(page.getByTestId("status-strip").innerText()).resolves.not.toMatch(/waiting/);
    await expect(serverPull(page)).resolves.toContain("Offline Synthetic Snack");
    await ctx.close();
  });

  it("Scenario: Resolve a sync conflict in the app", async () => {
    const a = await device(), b = await device();
    await link(a.page, "server"); await link(b.page, "server");
    const setRent = async (page: Page, amount: string, create = false) => {
      await nav(page, "Compass"); await page.getByRole("tab", { name: "Commitments" }).click();
      const com = page.getByRole("region", { name: /recurring commitments/i });
      await com.getByRole("button", { name: create ? /add commitment/i : /edit rent/i }).click();
      const form = page.getByRole("form", { name: /commitment/i });
      if (create) { await form.getByLabel("Name").fill("Rent"); await form.getByLabel("Frequency").selectOption("monthly"); }
      await form.getByLabel("Amount (USD)").fill(amount);
      await form.getByRole("button", { name: /save commitment/i }).click();
    };
    await setRent(a.page, "1500", true); await syncNow(a.page);
    await syncNow(b.page);
    await nav(b.page, "Compass"); await b.page.getByRole("tab", { name: "Commitments" }).click();
    await b.page.getByRole("region", { name: /recurring commitments/i }).getByText("Rent", { exact: true }).first().waitFor();
    await setRent(a.page, "1600"); await syncNow(a.page);
    await setRent(b.page, "1700");
    await nav(b.page, "Settings");
    await serverCard(b.page).getByRole("button", { name: /sync now/i }).click();
    const conflicts = b.page.getByRole("region", { name: /sync conflicts/i });
    await conflicts.getByText(/Rent/).first().waitFor();
    await expect(conflicts.innerText()).resolves.toMatch(/1,700\.00.*1,600\.00|1,600\.00.*1,700\.00/s);
    await expect(serverPull(b.page)).resolves.toMatch(/"amountMinor":160000/);   // nothing overwritten yet
    await conflicts.getByRole("button", { name: /keep this device's/i }).click();
    await syncNow(b.page);
    await expect(serverPull(b.page)).resolves.toMatch(/"amountMinor":170000/);
    await a.ctx.close(); await b.ctx.close();
  });

  it("Scenario: Ask the local AI through the server and approve its proposal", async () => {
    const { ctx, page } = await device();
    await link(page, "server");
    await nav(page, "Compass"); await page.getByRole("tab", { name: "Commitments" }).click();
    const com = page.getByRole("region", { name: /recurring commitments/i });
    await com.getByText("$1,700.00").waitFor();
    const ai = page.getByRole("region", { name: /^ask north$/i });
    await ai.getByLabel("Ask NORTH").fill("Find savings for me");
    await ai.getByRole("button", { name: /^ask$/i }).click();
    await ai.getByText(/Rent: \$1,700\.00 → \$1,600\.00/).waitFor();
    await expect(ai.innerText()).resolves.toMatch(/Local AI/);
    await expect(com.getByText("$1,700.00").count()).resolves.toBe(1);       // nothing changed before approval
    await ai.getByRole("button", { name: /approve change/i }).click();
    await com.getByText("$1,600.00").waitFor();
    await ctx.close();
  });

  it("Scenario: Erase everything from the app with a verifiable receipt", async () => {
    const { ctx, page } = await device();
    await link(page, "server");
    await serverCard(page).getByRole("button", { name: /erase everything/i }).click();
    const dlg = page.getByRole("dialog", { name: /erase everything/i });
    await dlg.getByLabel("Enrollment token").fill(TOKEN());
    await dlg.getByLabel("Type DELETE NORTH to confirm").fill("DELETE NORTH");
    await dlg.getByRole("button", { name: /^erase everything$/i }).click();
    const receipt = page.getByRole("dialog", { name: /deletion receipt/i });
    await receipt.getByText(/verified/i).first().waitFor();
    const text = await receipt.innerText();
    expect(text).toMatch(/ledgerTransactions\s*0|syncRecords\s*0/);
    expect(text).not.toMatch(/Phone Synthetic Lunch|Synthetic Snack/);
    await receipt.getByRole("button", { name: /close/i }).first().click();
    await page.getByLabel("Repeat passphrase").waitFor();                    // this device is back at first-time setup
    await ctx.close();
  });
});
