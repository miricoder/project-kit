/**
 * Slice 143 (PBI 45): read a receipt photo on this phone. Tesseract runs in a worker inside NORTH; its program and
 * English data come from NORTH's own site (kept on the phone after the first scan), so the photo never leaves it.
 */
type Progress = (p: number) => void;
type TestOcr = (file: Blob) => Promise<string>;
const testOcr = () => (globalThis as unknown as { __northTestOcr?: TestOcr }).__northTestOcr;

/** A phone photo made smaller and grey, which reads faster and as well. */
async function prepare(file: Blob): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d"); if (!g) return file;
    g.filter = "grayscale(1) contrast(1.2)"; g.drawImage(bmp, 0, 0, w, h); bmp.close();
    return await new Promise<Blob>((done) => c.toBlob((b) => done(b ?? file), "image/png"));
  } catch { return file; }
}

/** The text on a receipt photo. */
export async function readReceiptImage(file: Blob, onProgress: Progress = () => {}): Promise<string> {
  const t = testOcr();
  if (t) { onProgress(1); return t(file); }
  const { createWorker } = await import("tesseract.js");
  const base = new URL("./ocr/", document.baseURI).href;
  const worker = await createWorker("eng", 1, {
    workerPath: `${base}worker.min.js`, corePath: base, langPath: base, gzip: true, workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => { if (m.status === "recognizing text") onProgress(m.progress); },
  });
  try { return (await worker.recognize(await prepare(file))).data.text; } finally { await worker.terminate(); }
}
