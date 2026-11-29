/**
 * NORTH native shell for iPhone (free Personal Team build). It hosts the private NORTH web app
 * from the owner's tailnet origin, locked to that origin. Native SQLCipher storage is the next
 * native increment (ADR-0012); today the encrypted web vault runs inside the shell.
 * A free provisioning profile expires 7 days after signing: re-run scripts/install-ios.sh, or use
 * the installed PWA (Safari > Share > Add to Home Screen) which never needs re-signing.
 */
import Constants from "expo-constants";
import { useState } from "react";
import { SafeAreaView, StatusBar, Text, View } from "react-native";
import { WebView } from "react-native-webview";

const extra = (Constants.expoConfig?.extra ?? {}) as { origin?: string; signedAt?: string };
const origin = extra.origin ?? "";
const expires = extra.signedAt ? new Date(new Date(extra.signedAt).getTime() + 7 * 86_400_000) : null;

export default function App() {
  const [failed, setFailed] = useState(false);
  const soon = expires && expires.getTime() - Date.now() < 2 * 86_400_000;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#0D1420" }}>
      <StatusBar barStyle="light-content" />
      {soon && <Text style={{ color: "#F0C26A", padding: 8, textAlign: "center" }}>This build expires {expires!.toDateString()}. Re-sign from your Mac or use the Home Screen web app.</Text>}
      {failed ? (
        <View style={{ padding: 24 }}><Text style={{ color: "#EEF4FB", fontSize: 18 }}>Can't reach your NORTH server. Join your Tailscale network, or open the installed NORTH web app, which works offline.</Text></View>
      ) : (
        <WebView source={{ uri: `${origin}/#/today` }} originWhitelist={[origin]} setSupportMultipleWindows={false}
          javaScriptCanOpenWindowsAutomatically={false} allowsLinkPreview={false} sharedCookiesEnabled
          onShouldStartLoadWithRequest={(r) => r.url.startsWith(origin)} onError={() => setFailed(true)} style={{ backgroundColor: "#0D1420" }} />
      )}
    </SafeAreaView>
  );
}
