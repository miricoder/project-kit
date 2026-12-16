import { expect } from "vitest";
import { appendFileSync } from "node:fs";
import type { Locator, Page } from "playwright";
import { baseURL, launch, PASSPHRASE } from "./helpers.ts";


/**
 * Whole-app button audit (slice 43, owner bug report 2026-12-13: "Give it a window" did nothing visible).
 * Synthetic demo workspace on a phone, clock fixed. On every screen, and inside every sheet a button opens,
 * each button is clicked once: it must change what is on screen (text, a sheet, the route, focus, pressed
 * state), start a download or a file picker, and never throw. Destructive buttons are skipped.
 */
const SKIP = /delete|clear|erase|lock north|wipe|reset|^drop$|remove|sign out|disconnect|forget|cancel|^close$|not now|decide later|leave/i;
const TODAY = "2027-03-03";

type Screen = { name: string; go: (p: Page) => Promise<void>; group?: string; scope?: string };
const nav = (label: string) => async (p: Page) => { await p.locator(".bottomnav").getByRole("link", { name: label }).click(); await p.waitForTimeout(150); };
const planTab = (tab: "Windows" | "Timeline", sub?: string) => async (p: Page) => {
  await nav("Plan")(p);
  const b = p.getByRole("group", { name: "Plan mode" }).getByRole("button", { name: tab });
  if ((await b.getAttribute("aria-pressed")) !== "true") await b.click();
  if (sub) {
    const t = p.getByRole("tab", { name: sub });
    // A window level (Day, Week…) hides the section tabs; reopening Plan resets it.
    if (!(await t.isVisible())) { await nav("Compass")(p); await nav("Plan")(p); }
    await t.click();
  }
  await p.waitForTimeout(150);
};
const SCREENS: Screen[] = [
  { name: "Compass", go: nav("Compass") },
  { name: "Goals", go: nav("Goals") },
  { name: "Plan · Windows", go: planTab("Windows"), group: "Windows" },
  { name: "Plan · Windows · Style", go: planTab("Windows", "Style & what-if"), group: "Windows", scope: "[role=tabpanel]" },
  { name: "Plan · Windows · Claude", go: planTab("Windows", "Plan with Claude"), group: "Windows", scope: "[role=tabpanel]" },
  { name: "Plan · Timeline", go: planTab("Timeline") },
  { name: "Forecast", go: nav("Forecast") },
  { name: "Workspace", go: nav("Workspace") },
];

const state = (p: Page) => p.evaluate(() => [
  document.body.innerText, location.hash, document.querySelectorAll("dialog[open]").length,
  document.activeElement?.outerHTML.slice(0, 200) ?? "",
  [...document.querySelectorAll("[aria-pressed],[aria-selected],[aria-expanded],input")].map((e) => `${e.getAttribute("aria-pressed")}${e.getAttribute("aria-selected")}${e.getAttribute("aria-expanded")}${(e as HTMLInputElement).value ?? ""}${(e as HTMLInputElement).checked ?? ""}`).join(","),
].join("\u0001"));

async function dismiss(p: Page) {
  for (let k = 0; k < 3 && (await p.locator("dialog[open]").count()); k++) { await p.keyboard.press("Escape"); await p.waitForTimeout(80); }
}
async function label(b: Locator): Promise<string> {
  return ((await b.getAttribute("aria-label")) ?? (await b.innerText().catch(() => "")) ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
}
// A sub-tab screen checks only its own panel: the rest of the screen is the "Plan · Windows" part's.
const buttons = (p: Page, inDialog: boolean, scope?: string) => (inDialog ? p.locator("dialog[open]").last() : p.locator(scope ? `main ${scope}` : "main")).locator("button:visible, a.btn:visible, [role=tab]:visible, summary:visible");

const checked: string[] = [];
let zoomed = false;
/** Click one button; report when nothing happened or an error was thrown. */
async function probe(p: Page, b: Locator, where: string, problems: string[], errors: string[]): Promise<boolean> {
  const name = await label(b);
  if (!name || SKIP.test(name) || !(await b.isEnabled().catch(() => false))) return false;
  if ((await b.getAttribute("aria-pressed")) === "true" || (await b.getAttribute("aria-selected")) === "true") return false;   // already chosen
  checked.push(`${where} › ${name}`);
  const before = await state(p), errs = errors.length;
  let other = false;
  const onDl = () => { other = true; };
  p.once("download", onDl); p.once("filechooser", onDl); p.once("popup", onDl);
  // A tap that fails once is retried with the button in the middle of the screen (where a person would tap it);
  // only a button still covered there is a problem.
  const tap = async () => { try { await b.click({ timeout: 3000 }); } catch { await b.evaluate((el) => el.scrollIntoView({ block: "center" })); await p.waitForTimeout(300); await b.click({ timeout: 3000 }); } };
  try { await tap(); } catch (e) {
    const why = String(e).split("\n").find((l) => /intercepts pointer events/.test(l))?.replace(/\x1b\[[0-9;]*m/g, "").trim() ?? String(e).split("\n")[0];
    const under = await b.evaluate((el) => {
      el.scrollIntoView({ block: "center" });
      const r = el.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      const fixed = [...document.querySelectorAll("body *")].filter((x) => ["fixed", "sticky"].includes(getComputedStyle(x).position) && x.getBoundingClientRect().height > 0)
        .map((x) => `${x.tagName.toLowerCase()}.${(x as HTMLElement).className}`).slice(0, 6);
      return `y=${Math.round(r.y)} vh=${innerHeight} top=${top?.tagName.toLowerCase()}.${(top as HTMLElement | null)?.className ?? ""} fixed=[${fixed.join(" ")}] dialogs=${document.querySelectorAll("dialog[open]").length}`;
    }).catch(() => "");
    problems.push(`${where} › “${name}”: cannot be clicked (${why}; ${under})`); return false;
  }
  await p.waitForTimeout(150);
  p.off("download", onDl); p.off("filechooser", onDl); p.off("popup", onDl);
  // The page must stay as wide as the phone: wider content makes a phone zoom out and taps land off target.
  const fit = await p.evaluate(() => ({ iw: innerWidth, sw: document.documentElement.scrollWidth,
    el: [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).slice(-2).map((e) => `${e.tagName.toLowerCase()}.${(e as HTMLElement).className} "${(e as HTMLElement).innerText?.slice(0, 40) ?? ""}"`).join(" ; ") }));
  if ((fit.iw !== 390 || fit.sw > 391) && !zoomed) { zoomed = true; problems.push(`${where} › “${name}”: page became wider than the phone (width ${fit.iw}, content ${fit.sw}) ${fit.el}`); }
  if (errors.length > errs) problems.push(`${where} › “${name}”: error ${errors.slice(errs).join(" | ").slice(0, 200)}`);
  else if (!other && (await state(p)) === before) problems.push(`${where} › “${name}”: nothing visible happened`);
  return (await p.locator("dialog[open]").count()) > 0;
}

/** Click every button on the named screens (and inside every sheet they open). Split across files so they run side by side (slice 46). */
export async function auditButtons(screens: string[]) {
    const ctx = await (await launch()).newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark", acceptDownloads: true });
    ctx.setDefaultTimeout(8000);
    const p = await ctx.newPage();
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
    p.on("dialog", (d) => void d.accept());
    await p.clock.setFixedTime(new Date(`${TODAY}T09:10:00`));
    await p.goto(baseURL() + "/");
    await p.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
    await p.getByLabel("Repeat passphrase").fill(PASSPHRASE);
    await p.getByRole("button", { name: /explore with synthetic demo data/i }).click();
    await p.getByTestId("hero-story").waitFor({ timeout: 30_000 });
    // Some plans and a running window so Plan has something on every control.
    await planTab("Windows")(p);
    await p.getByTestId("start-window").click(); await p.getByTestId("start-go").click();
    const add = async (t: string) => { await p.getByLabel("New plan").fill(t); await p.getByRole("button", { name: "Add", exact: true }).click(); };
    for (const t of ["Export photos 09:12-09:20", "Email the bank 09:15 30m !high", "Pay rent by 17:00", "Gym tomorrow 7-8am", "Renew passport later", "Standup every weekday"]) await add(t);
    await p.getByRole("button", { name: "Previous day" }).click(); await add("Unfinished from yesterday");
    // Move the clock on so plans roll over three times (a stuck plan), windows end without a close-out,
    // and yesterday's plan asks for a decision: the conditional controls show too. Plans wait in an ended
    // window for its close-out (slice 59), so three ended windows are closed out with plans left for later.
    for (const [n, t] of ["09:25", "11:31", "13:31", "15:31", "17:31"].entries()) {
      await p.clock.setFixedTime(new Date(`${TODAY}T${t}:00`));
      await dismiss(p); await nav("Compass")(p); await planTab("Windows")(p);
      await p.waitForTimeout(300); await dismiss(p);
      if (n > 0 && n < 4 && await p.getByTestId("windows-ended").count()) {
        await p.getByTestId("windows-ended").getByRole("button", { name: /^Close out/ }).click();
        await p.getByTestId("closeout").getByTestId("closeout-save").click();
        await dismiss(p); await nav("Compass")(p); await planTab("Windows")(p);
      }
    }
    await dismiss(p);
    await p.getByTestId("analysis-stuck").waitFor();

    const problems: string[] = [];
    const seen = new Set<string>();
    // Untried buttons, found by name each time, so buttons that appear or move after a click are still tried.
    const nextUntried = async (scope: Locator, where: string): Promise<{ b: Locator; name: string } | null> => {
      // All labels in one round trip (same rule as label()): reading them one by one took most of the run.
      const names = await scope.evaluateAll((els) => els.map((el) => ((el.getAttribute("aria-label") ?? (el as HTMLElement).innerText ?? "").replace(/\s+/g, " ").trim().slice(0, 60)).replace(/\b\d\d:\d\d\b/g, "HH:MM")));
      // Times are masked: a label like "Window 5 · 15:30 to 16:30. Edit window" changes when its own sheet moves the end, and is still one button.
      const i = names.findIndex((name) => name && !seen.has(`${where} › ${name}`));
      return i < 0 ? null : { b: scope.nth(i), name: names[i]! };
    };
    // AUDIT_SCREENS=Workspace,Goals limits the run while investigating.
    const only = process.env.AUDIT_SCREENS?.split(",") ?? screens;
    for (const s of SCREENS.filter((x) => only.some((o) => x.name === o || (o.endsWith("*") && x.name.startsWith(o.slice(0, -1)))))) {
      for (let guard = 0; guard < 150; guard++) {
        await dismiss(p); await s.go(p);
        const key = s.group ?? s.name;
        const hit = await nextUntried(buttons(p, false, s.scope), key);
        if (!hit) break;
        seen.add(`${key} › ${hit.name}`);
        const opened = await probe(p, hit.b, s.name, problems, errors);
        if (!opened) continue;
        // Everything inside the sheet it opened.
        const where = `${key} › ${hit.name}`;
        for (let g2 = 0; g2 < 60; g2++) {
          if (g2 > 0) {
            await dismiss(p); await s.go(p);
            const re = new RegExp(`^\\s*${hit.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/HH:MM/g, "\\d\\d:\\d\\d")}`);
            const again = buttons(p, false, s.scope).filter({ hasText: re }).or(p.locator("main").getByLabel(re)).first();
            if (!(await again.count())) break;
            await again.click({ timeout: 3000 }).catch(() => undefined); await p.waitForTimeout(150);
            if (!(await p.locator("dialog[open]").count())) break;
          }
          const inner = await nextUntried(buttons(p, true), where);
          if (!inner) break;
          seen.add(`${where} › ${inner.name}`);
          await probe(p, inner.b, where, problems, errors);
        }
      }
    }
    await ctx.close();
    // AUDIT_LOG=<file> keeps the list of every button checked.
    if (process.env.AUDIT_LOG) appendFileSync(process.env.AUDIT_LOG, `CHECKED ${checked.length}:\n${checked.join("\n")}\nPROBLEMS ${problems.length}:\n${problems.join("\n")}\n`);
    console.log(`AUDIT ${problems.length} problem(s):\n${problems.join("\n")}`);
    expect(problems).toEqual([]);
}

/** Every screen at 320, 360 and 390 px. */
export async function fitsWidth() {
    // Wider content makes a phone zoom the page out and taps land beside buttons (found by the audit above).
    const wide: string[] = [];
    for (const w of [320, 360, 390]) {
      const ctx = await (await launch()).newContext({ viewport: { width: w, height: 740 }, hasTouch: true, isMobile: true });
      const p = await ctx.newPage(); ctx.setDefaultTimeout(15_000);
      await p.clock.setFixedTime(new Date(`${TODAY}T09:10:00`));
      await p.goto(baseURL() + "/");
      await p.getByLabel("Local passphrase", { exact: true }).fill(PASSPHRASE);
      await p.getByLabel("Repeat passphrase").fill(PASSPHRASE);
      await p.getByRole("button", { name: /explore with synthetic demo data/i }).click();
      await p.getByTestId("hero-story").waitFor({ timeout: 30_000 });
      for (const s of SCREENS) {
        await dismiss(p); await s.go(p); await p.waitForTimeout(200);
        const r = await p.evaluate(() => ({ iw: innerWidth, sw: document.documentElement.scrollWidth }));
        if (r.iw !== w || r.sw > w) wide.push(`${w} px · ${s.name}: page ${Math.max(r.iw, r.sw)} px wide`);
      }
      await ctx.close();
    }
    expect(wide).toEqual([]);
}
