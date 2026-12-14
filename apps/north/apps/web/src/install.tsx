import { useEffect, useState } from "react";
import { Modal } from "./components/ui.tsx";

type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
export type Platform = "ios" | "ios-other" | "mac-safari" | "android" | "desktop" | "unsupported";

export function platform(ua = navigator.userAgent): Platform {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (ios) return /CriOS|FxiOS|EdgiOS/.test(ua) ? "ios-other" : "ios";
  if (/Android/.test(ua)) return "android";
  if (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua)) return "mac-safari";
  if (/Firefox/.test(ua)) return "unsupported";
  return "desktop";
}

export const isStandalone = (): boolean =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** Install state: a captured browser prompt where one exists, otherwise platform instructions. */
export function useInstall() {
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [installed, setInstalled] = useState(isStandalone);
  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e as Prompt); };
    const onInstalled = () => { setInstalled(true); setPrompt(null); };
    addEventListener("beforeinstallprompt", onPrompt);
    addEventListener("appinstalled", onInstalled);
    return () => { removeEventListener("beforeinstallprompt", onPrompt); removeEventListener("appinstalled", onInstalled); };
  }, []);
  return { installed, prompt, clear: () => setPrompt(null) };
}

const STEPS: Record<Platform, string[]> = {
  ios: ["Tap the Share button (the square with an arrow) in Safari's toolbar.", "Scroll down and tap “Add to Home Screen”.", "Tap Add. NORTH opens full-screen from its own icon and works offline."],
  "ios-other": ["Tap the Share button in this browser.", "Tap “Add to Home Screen” (if it is missing, open this page in Safari and use Share → Add to Home Screen).", "Tap Add."],
  "mac-safari": ["In Safari's menu bar choose File → Add to Dock.", "Click Add. NORTH opens in its own window from the Dock."],
  android: ["Open the browser menu (⋮).", "Tap “Install app” or “Add to Home screen”."],
  desktop: ["Click the install icon at the right of the address bar, or open the browser menu and choose “Install NORTH”."],
  unsupported: ["This browser cannot install web apps. Open NORTH in Chrome, Edge or Safari to install it."],
};

export function InstallButton({ className = "btn", label = "Install app" }: { className?: string; label?: string }) {
  const { installed, prompt, clear } = useInstall();
  const [open, setOpen] = useState(false);
  if (installed) return null;
  const p = platform();
  return (<>
    <button type="button" className={className} onClick={async () => {
      if (prompt) { await prompt.prompt(); await prompt.userChoice.catch(() => undefined); clear(); }
      else setOpen(true);
    }}>{label}</button>
    <Modal open={open} onClose={() => setOpen(false)} title="Install NORTH">
      <p className="muted">Installed, NORTH has its own icon, opens full-screen without browser bars, works offline and updates itself.</p>
      <ol className="grid" style={{ gap: 6, paddingLeft: 20, margin: 0 }}>{STEPS[p].map((s) => <li key={s}>{s}</li>)}</ol>
      {(p === "ios" || p === "ios-other") && <p className="small muted">The installed app keeps its own encrypted storage, separate from Safari: unlock it once with your passphrase (or restore a backup) after installing.</p>}
      <button className="btn" type="button" onClick={() => setOpen(false)}>Done</button>
    </Modal>
  </>);
}

/** Shown when a new version has taken over: reload to use it. */
export function UpdateBanner() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const had = Boolean(navigator.serviceWorker.controller);
    const on = () => { if (had) setReady(true); };
    navigator.serviceWorker.addEventListener("controllerchange", on);
    return () => navigator.serviceWorker.removeEventListener("controllerchange", on);
  }, []);
  // A Home Screen app brought back to the front keeps running its old version: check the live build
  // when NORTH is back on screen and every 10 minutes, and ask the browser to fetch the new one.
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const v = await (await fetch("./version.json", { cache: "no-store" })).json() as { build?: string };
        if (v.build && v.build !== __NORTH_BUILD__) { setReady(true); void navigator.serviceWorker?.getRegistration().then((r) => r?.update()); }
      } catch { /* offline: try again later */ }
    };
    void check();
    const t = setInterval(() => void check(), 10 * 60_000);
    document.addEventListener("visibilitychange", check);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", check); };
  }, []);
  if (!ready) return null;
  return (
    <div className="card callout ok" role="status" style={{ display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
      <span>A new version of NORTH is ready.</span>
      <button className="btn primary" type="button" onClick={() => location.reload()}>Reload to update</button>
    </div>
  );
}
