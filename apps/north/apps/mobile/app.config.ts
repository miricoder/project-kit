// Bundle ID and the private origin come from the environment at build time (never committed).
import type { ExpoConfig } from "expo/config";
import base from "./app.json";

const bundleIdentifier = process.env.NORTH_BUNDLE_ID;
const origin = process.env.NORTH_ORIGIN ?? "";
if (!bundleIdentifier) throw new Error("Set NORTH_BUNDLE_ID, e.g. com.yourname.north (keep it the same every re-sign)");
if (!/^https:\/\//.test(origin)) throw new Error("Set NORTH_ORIGIN to your private https origin, e.g. https://north.<tailnet>.ts.net");

export default (): ExpoConfig => ({
  ...(base.expo as ExpoConfig),
  ios: { ...(base.expo.ios as ExpoConfig["ios"]), bundleIdentifier },
  extra: { origin, signedAt: new Date().toISOString() },
});
