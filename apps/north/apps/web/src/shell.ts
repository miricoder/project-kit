/**
 * Slice 103: on iPhone and iPad the page itself never scrolls. iOS 26 draws `position: fixed`
 * bars in the wrong place while the document scrolls (WebKit bug 301172), so the tab bar drifted
 * mid-screen. Instead the app is a screen-sized frame: the content scrolls inside `.main` and
 * the tab bar sits in the frame under it, not fixed. Other devices keep normal page scrolling.
 */
export const isAppleTouch = (ua: string, platform: string, touchPoints: number): boolean =>
  /iPhone|iPad|iPod/.test(ua) || (/Mac/.test(platform) && touchPoints > 1);

export function markShell(): void {
  try {
    if (isAppleTouch(navigator.userAgent, navigator.platform ?? "", navigator.maxTouchPoints ?? 0)) document.documentElement.dataset.shell = "ios";
  } catch { /* not in a browser */ }
}

/** What scrolls the page: `.main` inside the iOS frame (on a phone-width screen), else the document. */
export function pageScroller(): HTMLElement {
  const main = document.documentElement.dataset.shell === "ios" ? document.querySelector<HTMLElement>(".app > .main") : null;
  return main && getComputedStyle(main).overflowY === "auto" ? main : (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

/** Back to the top of the page, whichever element scrolls it. */
export function scrollPageTop(): void {
  try { window.scrollTo(0, 0); pageScroller().scrollTop = 0; } catch { /* not in a browser */ }
}
