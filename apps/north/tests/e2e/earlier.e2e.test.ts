import { afterAll, describe, expect, it } from "vitest";
import { baseURL, closeBrowser, launch, PASSPHRASE } from "./helpers.ts";

afterAll(closeBrowser);

/** Owner bug 2026-12-16: earlier free slots could be shown but never hidden again. */
async function toggleEarlier(phone: boolean) {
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
  await (phone ? page.locator(".bottomnav").getByRole("link", { name: "Plan" }) : page.getByRole("link", { name: "Plan", exact: true }).first()).click();
  await page.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: "Windows" }).click();
  await page.getByTestId("view-windows").waitFor();
  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
  const slots = () => page.getByTestId("window-slot").count();
  const show = page.getByTestId("show-earlier");
  const label = await show.innerText();
  const n = Number(/Show (\d+) earlier free slot/.exec(label)?.[1]);
  expect(n).toBeGreaterThan(0);
  const before = await slots();
  await show.click();
  const hide = page.getByTestId("hide-earlier");
  expect(await hide.innerText()).toBe(label.replace("Show", "Hide"));
  expect(await hide.getAttribute("aria-expanded")).toBe("true");
  expect(await slots()).toBe(before + n);
  // Hide them again: back to where it was, and the button can show them again.
  await hide.click();
  expect(await slots()).toBe(before);
  expect(await show.innerText()).toBe(label);
  expect(await show.getAttribute("aria-expanded")).toBe("false");
  expect(errors).toEqual([]);
  await ctx.close();
}

describe("earlier free slots", () => {
  it("shows and hides earlier free slots (phone)", async () => { await toggleEarlier(true); });
  it("shows and hides earlier free slots (desktop)", async () => { await toggleEarlier(false); });
});
