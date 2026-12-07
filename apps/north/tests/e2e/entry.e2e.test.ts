import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

async function emptyWorkspace(): Promise<{ page: Page; close: () => Promise<void> }> {
  const ctx = await (await launch()).newContext({ viewport: { width: 1280, height: 900 } }); ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  await page.goto(baseURL() + "/");
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /start an empty workspace/i }).click();
  await page.getByTestId("view-today").waitFor();
  return { page, close: () => ctx.close() };
}
const nav = (page: Page, to: string) => page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: to }).click();
const firstOfNextMonth = () => { const d = new Date(); const n = new Date(d.getFullYear(), d.getMonth() + 1, 1); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-01`; };
const inDays = (k: number) => { const d = new Date(); d.setDate(d.getDate() + k); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

describe("entering real data", () => {
  it("Scenario: Set opening balances for a new workspace", async () => {
    const { page, close } = await emptyWorkspace();
    await nav(page, "Workspace");
    const card = page.getByRole("region", { name: /accounts & balances/i });
    await card.getByLabel("Opening balance for Checking").fill("5000");
    await card.getByLabel("Opening balance for Cash").fill("1000");
    await card.getByLabel("Amount owed on Credit card").fill("800");
    await card.getByRole("button", { name: /save balances/i }).click();
    await nav(page, "Today");
    await expect(page.getByTestId("net-liquidity-value").innerText()).resolves.toBe("$5,200.00");
    await expect(page.getByTestId("metric-debt").innerText()).resolves.toMatch(/\$800\.00/);
    await nav(page, "Workspace");
    await page.getByTestId("primary-total-workspace").getByText(/^0 transactions/).waitFor();   // opening balances are not income or expense
    await close();
  });

  it("Scenario: Create, edit and delete a recurring commitment", async () => {
    const { page, close } = await emptyWorkspace();
    await nav(page, "Workspace");
    const com = page.getByRole("region", { name: /recurring commitments/i });
    await com.getByRole("button", { name: /add commitment/i }).click();
    const form = page.getByRole("form", { name: /commitment/i });
    await form.getByLabel("Name").fill("Rent");
    await form.getByLabel("Amount (USD)").fill("1500");
    await form.getByLabel("Frequency").selectOption("monthly");
    await form.getByLabel("First date").fill(firstOfNextMonth());
    await form.getByRole("button", { name: /save commitment/i }).click();
    await com.getByRole("button", { name: /edit rent/i }).click();
    await page.getByRole("form", { name: /commitment/i }).getByLabel("Amount (USD)").fill("1600");
    await page.getByRole("form", { name: /commitment/i }).getByRole("button", { name: /save commitment/i }).click();
    await expect(com.getByText(/^Rent$/).count()).resolves.toBe(1);
    await nav(page, "Forecast");
    const rows = page.locator(".period-table tbody tr:not(.partial)");
    await expect(rows.first().innerText()).resolves.toMatch(/\$1,600/);
    await expect(page.locator(".period-table tbody").innerText()).resolves.not.toMatch(/\$1,500/);
    await nav(page, "Workspace");
    await com.getByRole("button", { name: /delete rent/i }).click();
    await page.getByRole("dialog", { name: /delete this commitment/i }).getByRole("button", { name: /^delete$/i }).click();
    await nav(page, "Forecast");
    await expect(page.locator(".period-table tbody").innerText()).resolves.not.toMatch(/\$1,600/);
    await close();
  });

  it("Scenario: Plan a trip with a flight and a stay", async () => {
    const { page, close } = await emptyWorkspace();
    await nav(page, "Forecast");
    await expect(page.getByTestId("sch-low").innerText()).resolves.toMatch(/90 days/);
    await nav(page, "Workspace");
    const trips = page.getByRole("region", { name: /^trips$/i });
    await trips.getByRole("button", { name: /add trip/i }).click();
    const form = page.getByRole("form", { name: /new trip/i });
    await form.getByLabel("Trip name").fill("Spring loop");
    await form.getByLabel("Flight date").fill(inDays(20));
    await form.getByLabel("Flight cost (USD)").fill("300");
    await form.getByLabel("Stay city").fill("Synthport");
    await form.getByLabel("Stay zone").selectOption("schengen");
    await form.getByLabel("Check-in").fill(inDays(20));
    await form.getByLabel("Check-out").fill(inDays(25));
    await form.getByLabel("Price per night (USD)").fill("80");
    await form.getByRole("button", { name: /save trip/i }).click();
    await trips.getByText("Spring loop", { exact: true }).waitFor();
    await expect(trips.innerText()).resolves.toMatch(/\$700\.00/);
    await nav(page, "Forecast");
    await expect(page.getByTestId("sch-low").innerText()).resolves.toMatch(/84 days/);
    const oneTime = await page.locator(".period-table tbody tr").evaluateAll((trs) => trs.reduce((s, tr) => s + Number((tr.children[3]?.textContent ?? "0").replace(/[$,]/g, "")), 0));
    expect(oneTime).toBe(700);
    await close();
  });

  it("Scenario: An empty workspace offers import first", async () => {
    // On a phone, the way the owner hit it: a fresh empty workspace, looking at Today.
    const ctx = await (await launch()).newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); ctx.setDefaultTimeout(20_000);
    const page = await ctx.newPage();
    await page.goto(baseURL() + "/");
    await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
    await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
    await page.getByRole("button", { name: /start an empty workspace/i }).click();
    const start = page.getByTestId("get-started");
    await start.waitFor();
    await start.getByRole("button", { name: "Import a file" }).click();
    await page.getByTestId("view-workspace").waitFor();
    // The import center is the first thing on Workspace and is scrolled into view.
    await expect.poll(() => page.getByLabel("Choose a file to import").evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; })).toBe(true);
    const { TEMPLATE_EXAMPLE } = await import("../../apps/web/src/template-text.ts");
    await page.getByLabel("Choose a file to import").setInputFiles({ name: "north.csv", mimeType: "text/csv", buffer: Buffer.from(TEMPLATE_EXAMPLE) });
    await page.getByRole("button", { name: /approve import/i }).click();
    await page.getByTestId("primary-total-workspace").getByText(/2 transactions/).waitFor();
    // Once there is data, Today no longer shows the get-started card.
    await page.locator(".bottomnav").getByRole("link", { name: "Today" }).click();
    await page.getByTestId("view-today").waitFor();
    await expect(page.getByTestId("get-started").count()).resolves.toBe(0);
    // Restore and Add accounts are offered too.
    await ctx.close();
  });

  it("Scenario: Link a travel cost to a trip from the import preview", async () => {
    const { page, close } = await emptyWorkspace();
    const { NORTH_TEMPLATE_HEADER } = await import("@north/domain");
    const csv = [NORTH_TEMPLATE_HEADER, "account,2027-01-01,,Checking,5000,,checking,,,,,,",
      "recurring,2027-02-10,,AAA-BBB multi-city airfare,-993.21,Checking,,airfare,once,,,,",
      "recurring,2027-02-11,,Booking fee flight,-20,Checking,,airfare,once,,,,",
      "flight,2027-06-02,,Alpha City → Beta City,,,,,,Synthetic Autumn,non-schengen,no,",
      "flight,2027-06-25,,Beta City → Home,,,,,,Synthetic Autumn,non-schengen,no,"].join("\n");
    await nav(page, "Workspace");
    await page.getByLabel("Choose a file to import").setInputFiles({ name: "north.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    const warnings = page.getByTestId("import-warnings");
    await expect.poll(() => warnings.locator("li").count()).toBe(2);
    await warnings.getByLabel("Link row 3 to a trip").selectOption({ label: "Synthetic Autumn (2 flights, 0 stays)" });
    await expect.poll(() => warnings.locator("li").count()).toBe(1);
    await warnings.getByRole("button", { name: "Keep as cost only" }).click();
    await expect.poll(() => page.getByTestId("import-warnings").count()).toBe(0);
    await page.getByRole("button", { name: /approve import/i }).click();
    await page.getByTestId("primary-total-workspace").getByText(/2 commitments · 1 trips/).waitFor();
    await close();
  });

  it("imports a NORTH template file through the import center", async () => {
    const { page, close } = await emptyWorkspace();
    const { TEMPLATE_EXAMPLE } = await import("../../apps/web/src/template-text.ts");
    await nav(page, "Workspace");
    await page.getByLabel("Choose a file to import").setInputFiles({ name: "north.csv", mimeType: "text/csv", buffer: Buffer.from(TEMPLATE_EXAMPLE) });
    await page.getByTestId("template-preview").getByText(/3<\/?strong>|3 accounts|accounts/).first().waitFor();
    await expect(page.getByTestId("template-preview").innerText()).resolves.toMatch(/3\s*accounts.*2\s*transactions.*3\s*recurring.*1\s*trips.*0\s*quarantined/s);
    await page.getByRole("button", { name: /approve import/i }).click();
    await page.getByTestId("primary-total-workspace").getByText(/2 transactions · 4 commitments · 1 trips/).waitFor();
    await close();
  });

  it("replaces the previous import when an updated file is imported (Re-import an updated file without double counting)", async () => {
    const { page, close } = await emptyWorkspace();
    const { TEMPLATE_EXAMPLE } = await import("../../apps/web/src/template-text.ts");
    await nav(page, "Workspace");
    const upload = async (csv: string) => {
      await page.getByLabel("Choose a file to import").setInputFiles({ name: "north.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
      await page.getByTestId("template-preview").waitFor();
    };
    await upload(TEMPLATE_EXAMPLE);
    await page.getByRole("button", { name: /approve import/i }).click();
    await upload(TEMPLATE_EXAMPLE.replace("Rent,-1500.00", "Rent,-1600.00"));
    await expect(page.getByLabel(/replace my previous import/i).isChecked()).resolves.toBe(true);
    await page.getByRole("button", { name: /approve import/i }).click();
    const com = page.getByRole("region", { name: /recurring commitments/i });
    await com.getByText("$1,600.00").waitFor();
    await expect(com.getByText("$1,500.00").count()).resolves.toBe(0);
    await page.getByTestId("primary-total-workspace").getByText(/2 transactions · 4 commitments · 1 trips/).waitFor();
    await close();
  });

  it("shows the build version and hides the server card where no NORTH API exists (static hosting)", async () => {
    const { page, close } = await emptyWorkspace();
    await nav(page, "Workspace");
    await expect(page.getByTestId("build-id").innerText()).resolves.toMatch(/NORTH version [0-9a-f]{7}|NORTH version dev/);
    await page.waitForTimeout(500);
    await expect(page.getByRole("region", { name: /private server/i }).count()).resolves.toBe(0);
    await close();
  });

  it("Scenario: Name and rename the workspace", async () => {
    const { page, close } = await emptyWorkspace();
    await expect(page.getByTestId("workspace-name").innerText()).resolves.toBe("My workspace");
    await nav(page, "Workspace");
    await page.getByRole("button", { name: /rename workspace/i }).click();
    const form = page.getByRole("form", { name: /rename workspace/i });
    await form.getByLabel("Workspace name").fill("Plan 2027");
    await form.getByRole("button", { name: /^save$/i }).click();
    await expect(page.getByTestId("workspace-name").innerText()).resolves.toBe("Plan 2027");
    await nav(page, "Forecast");
    await expect(page.getByTestId("workspace-name").innerText()).resolves.toBe("Plan 2027");
    await page.getByTestId("status-strip").getByText(/Saved on device/).waitFor();
    await page.reload();
    await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
    await page.getByRole("button", { name: /^unlock/i }).click();
    await page.getByTestId("workspace-name").getByText("Plan 2027").waitFor();
    await close();
  });

  it("Scenario: See when an import is complete and what to review", async () => {
    const { page, close } = await emptyWorkspace();
    await nav(page, "Workspace");
    const { NORTH_TEMPLATE_HEADER } = await import("@north/domain");
    const csv = [NORTH_TEMPLATE_HEADER, "account,2027-01-01,,Main Checking,1000,,checking,,,,,,", "recurring,2027-04-19,,IAD–WAW flight,-600,Main Checking,,travel,once,,,,"].join("\n");
    await page.getByLabel("Choose a file to import").setInputFiles({ name: "plan.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await page.getByRole("button", { name: /approve import/i }).click();
    const done = page.getByRole("region", { name: /import complete/i });
    await done.waitFor();
    const text = await done.innerText();
    expect(text).toMatch(/plan\.csv/);
    expect(text).toMatch(/1 account/);
    expect(text).toMatch(/1 item to check/);
    await done.getByRole("button", { name: /review forecast/i }).click();
    await page.getByTestId("view-forecast").waitFor();
    await nav(page, "Workspace");
    await done.getByRole("button", { name: /mark as reviewed/i }).click();
    await expect(page.getByRole("region", { name: /import complete/i }).count()).resolves.toBe(0);
    await page.getByText(/Last import: plan\.csv .*reviewed/i).waitFor();
    await close();
  });
});
