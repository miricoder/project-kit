import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource/jetbrains-mono/400.css";
import "./styles.css";
import { StoreProvider } from "./store.tsx";
import { App } from "./App.tsx";
import { capturePairLink } from "./pairing.ts";

capturePairLink();

createRoot(document.getElementById("root")!).render(
  <StrictMode><StoreProvider><App /></StoreProvider></StrictMode>,
);

if ("serviceWorker" in navigator && import.meta.env.PROD && isSecureContext) {
  const register = () => navigator.serviceWorker.register("./sw.js", { scope: "./" })
    .catch((e: unknown) => console.warn("NORTH offline install unavailable:", e instanceof Error ? e.message : e));
  if (document.readyState === "complete") void register(); else addEventListener("load", () => void register(), { once: true });
}
