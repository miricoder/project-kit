import { useEffect } from "react";

/**
 * Keeps bars pinned to the bottom (tab bar, + button) on the real bottom edge.
 *
 * iOS (Home Screen app and Safari) can lay out `position: fixed` elements against a stale,
 * shorter viewport after the keyboard closes, so a `bottom: 0` bar floats mid-screen and moves
 * with scrolling. A fixed, full-height probe shows where the browser thinks the bottom is; the
 * visual viewport says where it really is. The difference is written to `--vv-shift`, which the
 * bars use as a translate. Where the browser is right (desktop, Android, tests) it stays 0.
 */
export const pinShift = (probeBottom: number, vvTop: number, vvHeight: number, vvScale: number, typing: boolean): number => {
  if (typing || Math.abs(vvScale - 1) > 0.01) return 0; // keyboard open or pinch-zoomed: leave the bars alone
  const d = Math.round(vvTop + vvHeight - probeBottom);
  return Math.abs(d) < 1 ? 0 : d;
};

/**
 * Slice 111 (owner bug 2026-12-25): the installed iPhone app always fills the whole screen, but when it comes back
 * from the background iOS can report a stale, shorter viewport to both the layout and the visual viewport, so the
 * frame (and its tab bar) ended mid-screen. On an iPhone Home Screen app the screen size is the truth: the frame's
 * height is set from it. Returns null where it can't be trusted (Safari with toolbars, iPad windows, other devices).
 */
export const fullScreenHeight = (ua: string, standalone: boolean, screenW: number, screenH: number, landscape: boolean): number | null => {
  if (!standalone || !/iPhone|iPod/.test(ua) || screenW <= 0 || screenH <= 0) return null;
  const portraitH = Math.max(screenW, screenH), portraitW = Math.min(screenW, screenH);
  return landscape ? portraitW : portraitH;
};
const isStandalone = () => (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia("(display-mode: standalone)").matches;
// Landscape when the page is wider than tall: a stale height is shorter, never shorter than the width in portrait.
const isLandscape = () => innerWidth > innerHeight;

const isTyping = () => {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return el.isContentEditable || tag === "TEXTAREA" || tag === "SELECT"
    || (tag === "INPUT" && !["button", "checkbox", "radio", "range", "submit", "reset", "color", "file"].includes((el as HTMLInputElement).type));
};

export function useViewportPin(): void {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const probe = document.createElement("div");
    probe.setAttribute("aria-hidden", "true");
    probe.style.cssText = "position:fixed;top:0;bottom:0;left:0;width:0;visibility:hidden;pointer-events:none";
    document.body.appendChild(probe);
    const root = document.documentElement;
    let raf = 0;
    const apply = () => {
      raf = 0;
      const shift = pinShift(probe.getBoundingClientRect().bottom, vv.offsetTop, vv.height, vv.scale, isTyping());
      root.style.setProperty("--vv-shift", `${shift}px`);
      const full = fullScreenHeight(navigator.userAgent, isStandalone(), screen.width, screen.height, isLandscape());
      if (full) root.style.setProperty("--app-h", `${full}px`); else root.style.removeProperty("--app-h");
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(apply); };
    const timers: number[] = [];
    // After the keyboard closes iOS settles late: check again a little later too.
    const onFocusOut = () => { schedule(); timers.push(window.setTimeout(schedule, 150), window.setTimeout(schedule, 500)); };
    vv.addEventListener("resize", schedule);
    vv.addEventListener("scroll", schedule);
    addEventListener("scroll", schedule, { passive: true });
    addEventListener("resize", schedule);
    addEventListener("orientationchange", schedule);
    document.addEventListener("focusin", schedule);
    document.addEventListener("focusout", onFocusOut);
    // Back from the background (slice 111): iOS settles late, so check again a few times.
    const onBack = () => { schedule(); timers.push(window.setTimeout(schedule, 150), window.setTimeout(schedule, 500), window.setTimeout(schedule, 1200)); };
    document.addEventListener("visibilitychange", onBack);
    addEventListener("pageshow", onBack);
    addEventListener("focus", onBack);
    schedule();
    return () => {
      if (raf) cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      vv.removeEventListener("resize", schedule);
      vv.removeEventListener("scroll", schedule);
      removeEventListener("scroll", schedule);
      removeEventListener("resize", schedule);
      removeEventListener("orientationchange", schedule);
      document.removeEventListener("focusin", schedule);
      document.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("visibilitychange", onBack);
      removeEventListener("pageshow", onBack);
      removeEventListener("focus", onBack);
      probe.remove();
      root.style.removeProperty("--vv-shift");
      root.style.removeProperty("--app-h");
    };
  }, []);
}
