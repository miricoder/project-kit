# Runbook — NORTH on iPhone

## Option A — installable web app (default, no re-signing)
1. Join your Tailscale network on the iPhone (Tailscale app).
2. In Safari open your private origin (`https://north.<tailnet>.ts.net`), sign in, unlock.
3. Share → **Add to Home Screen**. NORTH then opens full-screen and works offline from its encrypted local store.

## Option B — native app with a free Apple account (Personal Team)
Free provisioning profiles **expire after 7 days**; the app will not launch after that until you re-sign.
This is a limitation of the free account, not something NORTH can extend. TestFlight/App Store need the paid program.

1. On your Mac: Xcode (opened once), CocoaPods, Node 22, iPhone in Developer Mode, connected by cable.
2. `NORTH_BUNDLE_ID=com.yourname.north NORTH_ORIGIN=https://north.<tailnet>.ts.net ./scripts/install-ios.sh`
   (it runs `npx expo run:ios --device --configuration Release`, so no Metro server is needed on the phone).
3. First time only: Xcode → Signing & Capabilities → Team = your Personal Team.

### When the profile has expired
- Re-run step 2 with the **same bundle ID**; the app keeps its data container.
- Until then, use Option A — the Home Screen web app is always available as the fallback.
- Never put Apple account credentials in CI, files or scripts; signing is done in Xcode on your Mac.

### Verify on the device (manual evidence for the release gate)
- Launches without the Mac connected; offline banner appears in Airplane Mode; data persists across relaunch.
- Re-sign after expiry preserves data. Record the date and result in `docs/test-report.md`.
