import { describe, expect, it } from "vitest";
import { readFileSync, statSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";

const root = new URL("../../", import.meta.url).pathname;
const read = (p: string) => readFileSync(root + p, "utf8");

describe("iPhone delivery", () => {
  it("Scenario: Handle expired iOS personal provisioning", () => {
    const runbook = read("docs/runbooks/ios.md");
    // documented re-sign procedure with the same bundle identifier
    expect(runbook).toMatch(/expires? (after|every) 7 days/i);
    expect(runbook).toMatch(/scripts\/install-ios\.sh/);
    expect(runbook).toMatch(/same bundle (ID|identifier)/i);
    expect(runbook).toMatch(/--configuration Release/);
    // PWA fallback is documented and actually installable
    expect(runbook).toMatch(/Add to Home Screen/);
    const manifest = JSON.parse(read("apps/web/public/manifest.webmanifest"));
    expect(manifest.display).toBe("standalone");
    expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    expect(read("apps/web/index.html")).toMatch(/apple-touch-icon/);
    expect(existsSync(root + "apps/web/public/apple-touch-icon.png")).toBe(true);
    expect(read("apps/web/public/sw.js")).toMatch(/caches/);
    // no claim of indefinite native provisioning anywhere in the iOS docs or app copy
    const iosText = runbook + read("apps/mobile/app.json") + read("apps/mobile/App.tsx");
    expect(iosText).not.toMatch(/never expires|permanent(ly)? install|indefinite(ly)? (signed|installed)|App Store release/i);
    expect(read("apps/mobile/App.tsx")).toMatch(/expires/i);
    // the installer refuses to run without a Mac, Xcode and an owner-chosen bundle id, and signs locally only
    const script = read("scripts/install-ios.sh");
    expect(statSync(root + "scripts/install-ios.sh").mode & 0o111).toBeTruthy();
    expect(script).toMatch(/uname.*Darwin/);
    expect(script).toMatch(/xcodebuild/);
    expect(script).toMatch(/NORTH_BUNDLE_ID/);
    expect(script).toMatch(/--configuration Release/);
    expect(script).not.toMatch(/APPLE_ID|app-specific|password/i);           // no Apple credentials in scripts
    let refused = "";
    try { execFileSync("bash", [root + "scripts/install-ios.sh"], { encoding: "utf8", env: { PATH: process.env.PATH ?? "" } }); }
    catch (e) { refused = String((e as { stderr?: string }).stderr); }
    expect(refused).toMatch(/needs a Mac|set NORTH_BUNDLE_ID/);
  });

  it("the native shell carries no secrets and only talks to the owner's private https origin", () => {
    const app = JSON.parse(read("apps/mobile/app.json"));
    expect(app.expo.ios.bundleIdentifier).toBeUndefined();                    // set from NORTH_BUNDLE_ID at build time
    const cfg = read("apps/mobile/app.config.ts");
    expect(cfg).toMatch(/NORTH_BUNDLE_ID/);
    expect(cfg).toMatch(/NORTH_ORIGIN.*https/s);
    const all = cfg + read("apps/mobile/App.tsx") + JSON.stringify(app);
    expect(all).not.toMatch(/mongodb:\/\/|sk-[A-Za-z0-9]{10}|EXPO_PUBLIC_.*(KEY|TOKEN|SECRET)/);
    expect(read("apps/mobile/App.tsx")).toMatch(/originWhitelist/);
  });
});
