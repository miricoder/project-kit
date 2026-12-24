import { AssistantProvider } from "./assistant/Assistant.tsx";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource/jetbrains-mono/400.css";
import "./styles.css";
import { StoreProvider } from "./store.tsx";
import { App } from "./App.tsx";
import { LayoutGuard } from "./LayoutGuard.tsx";
import { capturePairLink } from "./pairing.ts";
import { markShell } from "./shell.ts";

markShell();
capturePairLink();

createRoot(document.getElementById("root")!).render(
  <StrictMode><StoreProvider><AssistantProvider><LayoutGuard><App /></LayoutGuard></AssistantProvider></StoreProvider></StrictMode>,
);

if ("serviceWorker" in navigator && import.meta.env.PROD && isSecureContext) {
  const register = () => navigator.serviceWorker.register("./sw.js", { scope: "./" })
    .catch((e: unknown) => console.warn("NORTH offline install unavailable:", e instanceof Error ? e.message : e));
  if (document.readyState === "complete") void register(); else addEventListener("load", () => void register(), { once: true });
  // A notification tapped while NORTH is open (slice 57): the service worker says where it belongs.
  navigator.serviceWorker.addEventListener("message", (e: MessageEvent) => {
    const d = e.data as { type?: string; route?: unknown } | null;
    if (d?.type === "north-open" && typeof d.route === "string" && /^#\/[a-z]+(\?open=(window|plan):[\w-]{1,64})?$/.test(d.route) && location.hash !== d.route) location.hash = d.route;
  });
}
