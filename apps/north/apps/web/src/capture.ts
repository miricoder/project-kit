/**
 * Screenshot export. Elements marked data-sensitive (account names, booking references) are
 * masked unless the owner explicitly opts in. The image is saved to this device only.
 */
export const UNREDACTED_OPT_IN = "I understand this image will show account names and booking references";

export function prepareCapture(root: HTMLElement, o: { unredacted?: boolean; optIn?: string }): HTMLElement {
  if (o.unredacted && o.optIn !== UNREDACTED_OPT_IN) throw new Error("Unredacted screenshots need explicit opt-in");
  const clone = root.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("script, iframe, object, embed, input[type=password]").forEach((n) => n.remove());
  if (!o.unredacted) clone.querySelectorAll<HTMLElement>("[data-sensitive]").forEach((n) => { n.textContent = "••••••"; });
  return clone;
}

/** Render the prepared clone to PNG via SVG foreignObject (same-origin, no network). */
export async function exportScreenshot(root: HTMLElement, o: { unredacted?: boolean; optIn?: string } = {}): Promise<Blob> {
  const clone = prepareCapture(root, o);
  const css = [...document.styleSheets].map((s) => { try { return [...s.cssRules].map((r) => r.cssText).join("\n"); } catch { return ""; } }).join("\n").replace(/url\([^)]*\)/g, "none");
  const { width, height } = root.getBoundingClientRect();
  const theme = document.documentElement.dataset.theme ?? "dark";
  const xhtml = new XMLSerializer().serializeToString(clone);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(width)}" height="${Math.ceil(height)}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" data-theme="${theme}" style="background:var(--bg);color:var(--text)"><style>${css.replace(/</g, "\\3c ")}</style>${xhtml}</div></foreignObject></svg>`;
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await img.decode();
  const scale = Math.min(2, devicePixelRatio || 1);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * scale); canvas.height = Math.ceil(height * scale);
  const g = canvas.getContext("2d")!;
  g.scale(scale, scale); g.drawImage(img, 0, 0);
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("could not render image"))), "image/png"));
}
