import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { inject } from "vitest";

export const baseURL = () => inject("baseURL");
let browser: Browser | undefined;
/**
 * Slice 104: Release 1 ships beside the classic layout (the one-tap rollback). The suites written before Release 1
 * keep testing the classic layout, so the rollback path stays fully covered: every context starts classic unless
 * a test opens NORTH with ?layout=r1 (or switches in the app), which is then remembered as usual.
 */
export async function launch(): Promise<Browser> {
  if (browser) return browser;
  const b = await chromium.launch();
  const newContext = b.newContext.bind(b);
  b.newContext = async (o) => {
    const ctx = await newContext(o);
    await ctx.addInitScript(() => { try { if (!localStorage.getItem("north.layout")) localStorage.setItem("north.layout", "classic"); } catch { /* opaque origin */ } });
    return ctx;
  };
  return (browser = b);
}
export async function closeBrowser() { await browser?.close(); browser = undefined; }

export async function open(opts: { width: number; height: number; theme?: "dark" | "light"; ctx?: BrowserContext }): Promise<{ ctx: BrowserContext; page: Page }> {
  const b = await launch();
  const ctx = opts.ctx ?? await b.newContext({ viewport: { width: opts.width, height: opts.height }, colorScheme: opts.theme ?? "dark" });
  ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  (page as Page & { errors: string[] }).errors = errors;
  await page.goto(baseURL() + "/");
  return { ctx, page };
}

export const PASSPHRASE = "correct horse synthetic";

/** First run: create the local passphrase, then load the synthetic demo. */
export async function loadDemo(page: Page) {
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByLabel("Repeat passphrase").fill(PASSPHRASE);
  await page.getByRole("button", { name: /explore with synthetic demo data/i }).click();
  await page.getByTestId("hero-story").waitFor({ timeout: 30_000 });
}

/** Later launches: unlock the encrypted local workspace. */
export async function unlock(page: Page) {
  await page.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
  await page.getByRole("button", { name: /^unlock/i }).click();
  await page.getByTestId("view-today").or(page.getByTestId("view-forecast")).first().waitFor({ timeout: 30_000 });
}

export const pageErrors = (page: Page): string[] => (page as Page & { errors: string[] }).errors ?? [];

/** Slice 117: every ⏸ and ✓ first asks "When did you start?"; answer "Yes, started HH:MM". */
export async function yesStarted(page: Page) {
  await page.getByRole("dialog", { name: "When did you start?" }).getByTestId("start-keep").click();
}
