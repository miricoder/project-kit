#!/usr/bin/env bash
# Install NORTH on your iPhone from your Mac with a free Apple account (Personal Team).
# The free signing expires 7 days after you install; run this again to re-sign with the SAME bundle ID.
#
#   NORTH_BUNDLE_ID=com.yourname.north NORTH_ORIGIN=https://north.<tailnet>.ts.net ./scripts/install-ios.sh
#
# Signing happens locally in Xcode. No Apple credentials are stored here or in CI.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
fail() { echo "install-ios: $*" >&2; exit 1; }

[[ "$(uname)" == "Darwin" ]] || fail "this needs a Mac with Xcode (use the PWA on other machines: Safari > Share > Add to Home Screen)"
command -v xcodebuild >/dev/null || fail "install Xcode from the Mac App Store and open it once"
command -v pod >/dev/null || fail "install CocoaPods: brew install cocoapods"
[[ -n "${NORTH_BUNDLE_ID:-}" ]] || fail "set NORTH_BUNDLE_ID, e.g. com.yourname.north — keep it identical every time"
[[ "${NORTH_ORIGIN:-}" == https://* ]] || fail "set NORTH_ORIGIN to your private https origin from 'tailscale serve'"

cd "$here/apps/mobile"
npm install
if [[ ! -d ios ]] || ! grep -q "$NORTH_BUNDLE_ID" ios/*.xcodeproj/project.pbxproj 2>/dev/null; then
  npx expo prebuild --platform ios --clean
fi
(cd ios && pod install)
echo
echo "Connect and unlock the iPhone (Developer Mode on). First time only: in Xcode open apps/mobile/ios/NORTH.xcworkspace"
echo "> NORTH target > Signing & Capabilities > Team = your Personal Team."
echo
npx expo run:ios --device --configuration Release
echo "Installed. This build expires on $(date -v+7d '+%a %d %b %Y'). Re-run this script before then."
