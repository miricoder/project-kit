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
// Slice 93: the money records live on Compass → Money (tabs), trips on Plan → Trips.
const money = async (page: Page, tab: "Transactions" | "Commitments" | "Accounts" | "Import") => {
  await nav(page, "Compass");
  await page.getByTestId("money-hub").getByRole("tab", { name: tab }).click();
};
const trips = async (page: Page) => {
  await nav(page, "Plan");
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Trips" }).click();
  await page.getByTestId("plan-trips").waitFor();
};
const tripTotal = async (page: Page) => { await trips(page); const t = await page.getByTestId("trip-total").innerText(); await money(page, "Transactions"); return t; };
const summary = (page: Page) => page.getByTestId("money-summary");
const firstOfNextMonth = () => { const d = new Date(); const n = new Date(d.getFullYear(), d.getMonth() + 1, 1); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-01`; };
const inDays = (k: number) => { const d = new Date(); d.setDate(d.getDate() + k); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

describe("entering real data", () => {
  it("Scenario: Set opening balances for a new workspace", async () => {
    const { page, close } = await emptyWorkspace();
    await money(page, "Accounts");
    const card = page.getByRole("region", { name: /accounts & balances/i });
    await card.getByLabel("Opening balance for Checking").fill("5000");
    await card.getByLabel("Opening balance for Cash").fill("1000");
    await card.getByLabel("Amount owed on Credit card").fill("800");
    await card.getByRole("button", { name: /save balances/i }).click();
    await nav(page, "Compass");
    await expect(page.getByTestId("net-liquidity-value").innerText()).resolves.toBe("$5,200.00");
    await page.getByTestId("more-metrics").locator("summary").click();   // card debt is folded under More numbers
    await expect(page.getByTestId("metric-debt").innerText()).resolves.toMatch(/\$800\.00/);
    await summary(page).getByText(/^0 transactions/).waitFor();   // opening balances are not income or expense
    await close();
  });

  it("Scenario: Create, edit and delete a recurring commitment", async () => {
    const { page, close } = await emptyWorkspace();
    await money(page, "Commitments");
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
    await money(page, "Commitments");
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
    await trips(page);
    const tripsCard = page.getByRole("region", { name: /^trips$/i });
    await tripsCard.getByRole("button", { name: /add trip/i }).click();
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
    await tripsCard.getByText("Spring loop", { exact: true }).waitFor();
    await expect(tripsCard.innerText()).resolves.toMatch(/\$700\.00/);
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
    // Compass → Money opens on the Import tab, scrolled into view (slice 93).
    await page.getByTestId("view-today").waitFor();
    await expect(page.getByTestId("money-hub").getByRole("tab", { name: "Import" }).getAttribute("aria-selected")).resolves.toBe("true");
    await expect.poll(() => page.getByLabel("Choose a file to import").evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; })).toBe(true);
    const { TEMPLATE_EXAMPLE } = await import("../../apps/web/src/template-text.ts");
    await page.getByLabel("Choose a file to import").setInputFiles({ name: "north.csv", mimeType: "text/csv", buffer: Buffer.from(TEMPLATE_EXAMPLE) });
    await page.getByRole("button", { name: /approve import/i }).click();
    await summary(page).getByText(/2 transactions/).waitFor();
    // Once there is data, Today no longer shows the get-started card.
    await page.locator(".bottomnav").getByRole("link", { name: "Compass" }).click();
    await page.getByTestId("view-today").waitFor();
    await expect(page.getByTestId("get-started").count()).resolves.toBe(0);
    // Restore and Add accounts are offered too.
    await ctx.close();
  });

  it("Scenario: Link a travel cost to a trip from the import preview", async () => {
    // On a phone: fix every problem in the preview itself, then approve. Synthetic data only.
    const ctx = await (await launch()).newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); ctx.setDefaultTimeout(20_000);
    const page = await ctx.newPage();
    await page.goto(baseURL() + "/");
    await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
    await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
    await page.getByRole("button", { name: /start an empty workspace/i }).click();
    await page.getByTestId("get-started").getByRole("button", { name: "Import a file" }).click();
    const { NORTH_TEMPLATE_HEADER } = await import("@north/domain");
    const csv = [NORTH_TEMPLATE_HEADER, "account,2027-01-01,,Checking,5000,,checking,,,,,,",
      "recurring,2027-02-10,,AAA-BBB multi-city airfare,-993.21,Checking,,airfare,once,,,,",   // row 3: names no trip
      "recurring,2027-31-02,,Rent,-1500,Checking,,housing,monthly,,,,",                        // row 4: impossible date
      "recurring,2027-02-11,,Booking fee flight,-20,Checking,,airfare,once,,,,",               // row 5: fine as a cost only
      "transaction,2027-01-05,,Synthetic test row,-1,Checking,,,,,,,",                         // row 6: owner leaves it out
      "flight,2027-06-02,,Alpha City → Beta City,,,,,,Synthetic Autumn,non-schengen,no,",
      "flight,2027-06-25,,Beta City → Home,,,,,,Synthetic Autumn,non-schengen,no,"].join("\n");
    await page.getByLabel("Choose a file to import").setInputFiles({ name: "plan.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    const review = page.getByTestId("import-review");
    const row = (n: number) => review.locator(`[data-row="${n}"]`);
    await expect.poll(() => review.getByTestId("import-row").count()).toBe(3);   // Needs attention: rows 3, 4, 5
    await expect(row(4).getAttribute("data-state")).resolves.toBe("rejected");
    // Fix the impossible date: the editor re-checks while typing.
    await row(4).getByRole("button", { name: "Edit row 4" }).click();
    await page.getByLabel("date", { exact: true }).fill("2027-02-01");
    await expect(page.getByTestId("import-row-live").innerText()).resolves.toMatch(/will be imported/);
    await page.getByRole("button", { name: "Save row" }).click();
    // Link the airfare to its trip by typing the trip name into its row.
    await row(3).getByRole("button", { name: "Edit row 3" }).click();
    await page.getByLabel("trip", { exact: true }).fill("Synthetic Autumn");
    await expect(page.getByTestId("import-row-live").innerText()).resolves.toMatch(/will be imported/);
    await page.getByRole("button", { name: "Save row" }).click();
    // The booking fee really is a cost only.
    await row(5).getByRole("button", { name: "Cost only" }).click();
    await expect.poll(() => review.getByTestId("import-row").count()).toBe(0);
    await expect(review.innerText()).resolves.toMatch(/Nothing needs attention/);
    // Leave a row out, then see the edits counted.
    await review.getByRole("button", { name: /^All/ }).click();
    await row(6).getByRole("button", { name: "Leave out row 6" }).click();
    await expect(page.getByTestId("import-review-counts").innerText()).resolves.toMatch(/1 left out · 2 edited/);
    // Add a missing row.
    await review.getByRole("button", { name: "Add a row" }).click();
    await page.getByLabel("type", { exact: true }).fill("schengen");
    await page.getByLabel("date", { exact: true }).fill("2027-03-01");
    await page.getByLabel("end_date", { exact: true }).fill("2027-03-05");
    await page.getByRole("button", { name: "Save row" }).click();
    await expect(row(9).getAttribute("data-state")).resolves.toBe("ready");
    // The corrected file can be downloaded.
    const [dl] = await Promise.all([page.waitForEvent("download"), review.getByRole("button", { name: "Download corrected file" }).click()]);
    expect(dl.suggestedFilename()).toBe("plan-corrected.csv");
    const text = (await (await dl.createReadStream()).toArray().then((c) => Buffer.concat(c as Buffer[]))).toString();
    expect(text).toContain("2027-02-01");
    expect(text).not.toContain("Synthetic test row");
    await page.getByRole("button", { name: /approve import/i }).click();
    await summary(page).getByText(/0 transactions · 3 commitments/).waitFor();
    await trips(page);
    await page.getByRole("region", { name: /^trips$/i }).getByText("Synthetic Autumn", { exact: true }).waitFor();
    await ctx.close();
  });

  it("Scenario: Resolve a likely duplicate trip cost during import", async () => {
    // Bug 20261207-NORTH-002 on a phone, synthetic data only: the payment row shows the stay row it
    // may duplicate, with the reasons; one tap counts it once and the choice is kept after approval.
    const ctx = await (await launch()).newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); ctx.setDefaultTimeout(20_000);
    const page = await ctx.newPage();
    await page.goto(baseURL() + "/");
    await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
    await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
    await page.getByRole("button", { name: /start an empty workspace/i }).click();
    await page.getByTestId("get-started").getByRole("button", { name: "Import a file" }).click();
    const { NORTH_TEMPLATE_HEADER } = await import("@north/domain");
    const csv = [NORTH_TEMPLATE_HEADER, "account,2027-01-01,,Checking,5000,,checking,,,,,,",
      "recurring,2027-05-01,,Hotel Delta City,-480,Checking,,lodging,once,Synthetic Summer,,,",   // row 3: the payment
      "stay,2027-06-01,2027-06-05,Delta City,120,Checking,,lodging,,Synthetic Summer,schengen,no,", // row 4: same stay, priced
      "stay,2027-06-05,2027-06-08,Epsilon Town,90,Checking,,lodging,,Synthetic Summer,schengen,no,"].join("\n"); // row 5: unrelated
    await page.getByLabel("Choose a file to import").setInputFiles({ name: "summer.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    const review = page.getByTestId("import-review");
    const row3 = review.locator('[data-row="3"]');
    await expect.poll(() => review.getByTestId("import-row").count()).toBe(1);        // only the payment, not the other stay
    await expect(row3.innerText()).resolves.toMatch(/Likely the same expense[\s\S]*same city/);
    await expect(row3.getByTestId("import-related").innerText()).resolves.toMatch(/Row 4 · stay · 2027-06-01 · Delta City/);
    await row3.getByRole("button", { name: "Same expense (count once)" }).click();
    await expect.poll(() => review.getByTestId("import-row").count()).toBe(0);
    await page.getByRole("button", { name: /approve import/i }).click();
    await summary(page).getByText(/1 commitments/).waitFor();
    // Counted once: $480 for Delta City (as the payment) + $270 for Epsilon Town (Plan → Trips).
    await expect(tripTotal(page)).resolves.toMatch(/\$750\.00/);
    const card = page.getByTestId("reconcile-card");
    await expect(card.getByTestId("reconcile-links").innerText()).resolves.toMatch(/Hotel Delta City[\s\S]*Pays for: .*Delta City/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await ctx.close();
  });

  it("Scenario: Change a trip cost relationship after import", async () => {
    // Post-import correction (case K): unlink, see the possible duplicate on Today, link again from Compass → Money.
    const ctx = await (await launch()).newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); ctx.setDefaultTimeout(20_000);
    const page = await ctx.newPage();
    await page.goto(baseURL() + "/");
    await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
    await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
    await page.getByRole("button", { name: /start an empty workspace/i }).click();
    await page.getByTestId("get-started").getByRole("button", { name: "Import a file" }).click();
    const { NORTH_TEMPLATE_HEADER } = await import("@north/domain");
    const csv = [NORTH_TEMPLATE_HEADER, "account,2027-01-01,,Checking,5000,,checking,,,,,,",
      "recurring,2027-05-01,,Hotel Delta City,-480,Checking,,lodging,once,Synthetic Summer,,,",
      "stay,2027-06-01,2027-06-05,Delta City,120,Checking,,lodging,,Synthetic Summer,schengen,no,"].join("\n");
    await page.getByLabel("Choose a file to import").setInputFiles({ name: "summer.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    // Approve without deciding: both are counted, and the question stays open after import.
    await page.getByTestId("import-review").locator('[data-row="3"]').getByRole("button", { name: "Keep both" }).waitFor();
    await page.getByRole("button", { name: /approve import/i }).click();
    await summary(page).getByText(/1 commitments/).waitFor();
    await expect(tripTotal(page)).resolves.toMatch(/\$960\.00/);
    await nav(page, "Compass");
    await page.getByTestId("reconcile-notice").getByRole("button", { name: "Review trip costs" }).click();
    const card = page.getByTestId("reconcile-card");
    const sug = card.getByTestId("reconcile-suggestion");
    await expect(sug.innerText()).resolves.toMatch(/Hotel Delta City[\s\S]*Delta City[\s\S]*Why: .*same city/);
    await sug.getByRole("button", { name: "Same expense (count once)" }).click();
    await card.getByTestId("reconcile-clear").waitFor();
    await expect(tripTotal(page)).resolves.toMatch(/\$480\.00/);
    // Change of mind: unlink, then link manually from the form.
    await card.getByRole("button", { name: "Unlink Hotel Delta City" }).click();
    await expect.poll(() => card.getByTestId("reconcile-suggestion").count()).toBe(1);
    await card.getByRole("button", { name: "Link a payment to stays or flights" }).click();
    const form = card.getByRole("form", { name: "Link a payment" });
    const v = await form.getByLabel("Payment").locator("option", { hasText: "Hotel Delta City" }).getAttribute("value");
    await form.getByLabel("Payment").selectOption(v!);
    await form.getByLabel(/stay in Delta City/).check();
    const before = await page.getByTestId("saved-chip").getAttribute("data-saved");
    await form.getByRole("button", { name: "Save link" }).click();
    await card.getByTestId("reconcile-clear").waitFor();
    await expect(tripTotal(page)).resolves.toMatch(/\$480\.00/);
    // Kept after a reload, once the encrypted save has finished (reloading sooner loses the change).
    await expect.poll(() => page.getByTestId("saved-chip").getAttribute("data-saved")).not.toBe(before);
    await page.reload();
    await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
    await page.getByRole("button", { name: /^unlock/i }).click();
    await money(page, "Transactions");
    await expect(page.getByTestId("reconcile-links").innerText()).resolves.toMatch(/Pays for: .*Delta City/);
    await ctx.close();
  });

  it("Scenario: Fix a bank CSV row before importing", async () => {
    const { page, close } = await emptyWorkspace();
    await money(page, "Import");
    const csv = ["Posted,Merchant,Value", "01/05/2027,Synthetic cafe,-4.50", "13/45/2027,Synthetic shop,-20.00"].join("\n");
    await page.getByLabel("Choose a file to import").setInputFiles({ name: "bank.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await page.getByRole("button", { name: /^Preview 2 rows/ }).click();
    const review = page.getByTestId("import-review");
    await expect(review.locator('[data-row="3"]').getAttribute("data-state")).resolves.toBe("rejected");
    await review.getByRole("button", { name: "Edit row 3" }).click();
    await page.getByLabel("Posted", { exact: true }).fill("01/06/2027");
    await page.getByRole("button", { name: "Save row" }).click();
    await expect(page.getByTestId("csv-preview").innerText()).resolves.toMatch(/2 new · 0 transfers paired · 0 duplicates skipped · 0 quarantined/);
    await page.getByRole("button", { name: /approve import/i }).click();
    await summary(page).getByText(/^2 transactions/).waitFor();
    await close();
  });

  it("imports a NORTH template file through the import center", async () => {
    const { page, close } = await emptyWorkspace();
    const { TEMPLATE_EXAMPLE } = await import("../../apps/web/src/template-text.ts");
    await money(page, "Import");
    await page.getByLabel("Choose a file to import").setInputFiles({ name: "north.csv", mimeType: "text/csv", buffer: Buffer.from(TEMPLATE_EXAMPLE) });
    await page.getByTestId("template-preview").getByText(/3<\/?strong>|3 accounts|accounts/).first().waitFor();
    await expect(page.getByTestId("template-preview").innerText()).resolves.toMatch(/3\s*accounts.*2\s*transactions.*3\s*recurring.*1\s*trips.*0\s*quarantined/s);
    await page.getByRole("button", { name: /approve import/i }).click();
    await summary(page).getByText(/2 transactions · 4 commitments/).waitFor();
    await close();
  });

  it("replaces the previous import when an updated file is imported (Re-import an updated file without double counting)", async () => {
    const { page, close } = await emptyWorkspace();
    const { TEMPLATE_EXAMPLE } = await import("../../apps/web/src/template-text.ts");
    await money(page, "Import");
    const upload = async (csv: string) => {
      await page.getByLabel("Choose a file to import").setInputFiles({ name: "north.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
      await page.getByTestId("template-preview").waitFor();
    };
    await upload(TEMPLATE_EXAMPLE);
    await page.getByRole("button", { name: /approve import/i }).click();
    await upload(TEMPLATE_EXAMPLE.replace("Rent,-1500.00", "Rent,-1600.00"));
    await expect(page.getByLabel(/replace my previous import/i).isChecked()).resolves.toBe(true);
    await page.getByRole("button", { name: /approve import/i }).click();
    await page.getByTestId("money-hub").getByRole("tab", { name: "Commitments" }).click();
    const com = page.getByRole("region", { name: /recurring commitments/i });
    await com.getByText("$1,600.00").waitFor();
    await expect(com.getByText("$1,500.00").count()).resolves.toBe(0);
    await summary(page).getByText(/2 transactions · 4 commitments/).waitFor();
    await close();
  });

  it("shows the build version and hides the server card where no NORTH API exists (static hosting)", async () => {
    const { page, close } = await emptyWorkspace();
    await nav(page, "Settings");
    await expect(page.getByTestId("build-id").innerText()).resolves.toMatch(/NORTH version [0-9a-f]{7}|NORTH version dev/);
    await page.waitForTimeout(500);
    await expect(page.getByRole("region", { name: /private server/i }).count()).resolves.toBe(0);
    await close();
  });

  it("Scenario: Name and rename the workspace", async () => {
    const { page, close } = await emptyWorkspace();
    await expect(page.getByTestId("workspace-name").innerText()).resolves.toBe("My workspace");
    await nav(page, "Settings");   // rename moved to Settings → Privacy in slice 93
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
    await money(page, "Import");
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
    await money(page, "Import");
    await done.getByRole("button", { name: /mark as reviewed/i }).click();
    await expect(page.getByRole("region", { name: /import complete/i }).count()).resolves.toBe(0);
    await page.getByText(/Last import: plan\.csv .*reviewed/i).waitFor();
    await close();
  });
});
