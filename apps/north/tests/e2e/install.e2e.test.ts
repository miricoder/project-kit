import { afterAll, describe, expect, it } from "vitest";
import { baseURL, closeBrowser, launch, loadDemo } from "./helpers.ts";

afterAll(closeBrowser);
const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

describe("install NORTH as an app from the web app", () => {
  it("offers one-click install where the browser supports it", async () => {
    const ctx = await (await launch()).newContext({ viewport: { width: 1280, height: 800 } }); ctx.setDefaultTimeout(20_000);
    const page = await ctx.newPage();
    await page.goto(baseURL() + "/");
    await loadDemo(page);
    await page.evaluate(() => {
      const e = new Event("beforeinstallprompt") as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
      e.prompt = async () => { (window as unknown as { prompted: boolean }).prompted = true; };
      e.userChoice = Promise.resolve({ outcome: "accepted" });
      window.dispatchEvent(e);
    });
    await page.getByRole("button", { name: /install app/i }).first().click();
    await expect(page.evaluate(() => (window as unknown as { prompted?: boolean }).prompted)).resolves.toBe(true);
    await ctx.close();
  });

  it("shows Add to Home Screen steps on iPhone, where no install prompt exists", async () => {
    const ctx = await (await launch()).newContext({ viewport: { width: 390, height: 844 }, userAgent: IPHONE_UA, isMobile: true, hasTouch: true }); ctx.setDefaultTimeout(20_000);
    const page = await ctx.newPage();
    await page.goto(baseURL() + "/");
    await loadDemo(page);
    await page.getByRole("button", { name: /install app/i }).first().click();
    const dlg = page.getByRole("dialog", { name: /install north/i });
    await expect(dlg.innerText()).resolves.toMatch(/Share.*Add to Home Screen/s);
    await ctx.close();
  });

  it("hides the install option once NORTH runs as an installed app", async () => {
    const ctx = await (await launch()).newContext({ viewport: { width: 390, height: 844 } }); ctx.setDefaultTimeout(20_000);
    await ctx.addInitScript(() => {
      const real = window.matchMedia.bind(window);
      window.matchMedia = (q: string) => (q.includes("display-mode: standalone") ? ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList) : real(q));
    });
    const page = await ctx.newPage();
    await page.goto(baseURL() + "/");
    await loadDemo(page);
    await expect(page.getByRole("button", { name: /install app/i }).count()).resolves.toBe(0);
    await ctx.close();
  });
});
