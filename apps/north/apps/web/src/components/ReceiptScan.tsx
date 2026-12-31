import { useMemo, useState } from "react";
import { checkReceipt, guessClass, learnedClasses, parseAmount, parseReceipt, RECEIPT_CLASSES, type Receipt, type ReceiptLine } from "@north/domain";
import { usd } from "../fmt.ts";
import { readReceiptImage } from "../ocr.ts";

/**
 * Slice 143 (PBI 45): Scan receipt on a store run. The photo is read on this phone, then every line, price and class
 * is shown to check and fix. The lines are checked against the receipt's own subtotal and total; a difference is
 * shown and Approve says so. Approve adds the lines as bought, counting in today's spending.
 */
const money = (minor?: number) => (minor === undefined ? "" : (minor / 100).toFixed(2));
const toMinor = (t: string): number | undefined => {
  const s = t.replace(/[$,\s]/g, "");
  if (!s) return undefined;
  try { return parseAmount(s, "USD").minor; } catch { return Number.NaN; }
};
interface Row { id: string; text: string; price: string; cls: string; guessed: boolean; custom?: boolean }

export function ScanReceipt({ past, onApprove }: { past: readonly Receipt[]; onApprove: (r: Receipt) => void }) {
  const [phase, setPhase] = useState<{ kind: "idle" } | { kind: "reading"; p: number } | { kind: "review"; text: string }>({ kind: "idle" });
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");
  const [store, setStore] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [sub, setSub] = useState(""), [tax, setTax] = useState(""), [total, setTotal] = useState("");
  const learned = useMemo(() => learnedClasses(past), [past]);
  // The starter classes, then any class of my own from earlier receipts.
  const classes = useMemo(() => [...new Set([...RECEIPT_CLASSES, ...past.flatMap((r) => r.lines.map((l) => l.cls)).filter((c) => c && c !== "Tax")])], [past]);

  const read = async (file: File | undefined) => {
    if (!file) return;
    setErr(""); setDone(""); setPhase({ kind: "reading", p: 0 });
    try {
      const text = await readReceiptImage(file, (p) => setPhase({ kind: "reading", p }));
      const r = parseReceipt(text);
      setStore(r.store ?? "");
      setRows(r.lines.map((l) => ({ id: crypto.randomUUID().slice(0, 8), text: l.text, price: money(l.priceMinor), cls: guessClass(l.text, learned), guessed: true })));
      setSub(money(r.subtotalMinor)); setTax(money(r.taxMinor)); setTotal(money(r.totalMinor));
      setPhase({ kind: "review", text });
    } catch (e) {
      setErr(`The photo could not be read: ${e instanceof Error ? e.message : String(e)}`); setPhase({ kind: "idle" });
    }
  };

  if (phase.kind !== "review") return (
    <div className="grid" style={{ gap: 6 }}>
      <label className={`btn receipt-scan${phase.kind === "reading" ? " busy" : ""}`} data-testid="receipt-scan">
        📷 {phase.kind === "reading" ? "Reading the receipt…" : "Scan receipt"}
        <input type="file" accept="image/*" capture="environment" className="sr-only" data-testid="receipt-file" disabled={phase.kind === "reading"}
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void read(f); }} />
      </label>
      {phase.kind === "reading" && <p className="small muted" style={{ margin: 0 }} data-testid="receipt-reading" role="status">
        Reading on this phone, nothing is sent{phase.p > 0 ? ` · ${Math.round(phase.p * 100)}%` : ""}. The first scan also gets the reader (about 7 MB).</p>}
      {err && <p className="small bad" style={{ margin: 0 }} role="alert" data-testid="receipt-error">{err}</p>}
      {done && <p className="small good" style={{ margin: 0 }} role="status" data-testid="receipt-done">{done}</p>}
    </div>
  );

  const lines = rows.map((r) => ({ ...r, minor: toMinor(r.price) }));
  const badRow = lines.some((l) => !l.text.trim() || !l.cls.trim() || l.minor === undefined || Number.isNaN(l.minor) || l.minor <= 0);
  const nums = { subtotalMinor: toMinor(sub), taxMinor: toMinor(tax), totalMinor: toMinor(total) };
  const badNum = Object.values(nums).some((n) => n !== undefined && Number.isNaN(n));
  const ck = checkReceipt({ lines: lines.map((l) => ({ priceMinor: l.minor && l.minor > 0 ? l.minor : 0 })), ...nums });
  const spend = ck.linesMinor + (nums.taxMinor ?? 0);
  const where = ck.against === "subtotal" ? "subtotal" : "total less tax";
  const note = !ck.against ? "No subtotal or total was read. Type the receipt's total so the lines can be checked."
    : ck.diffMinor < 0 ? `The lines add up to ${usd(ck.linesMinor)}, but the receipt's ${where} is ${usd(ck.expectMinor!)}: ${usd(-ck.diffMinor)} is missing. Fix a price or add a line.`
    : ck.diffMinor > 0 ? `The lines add up to ${usd(ck.linesMinor)}, but the receipt's ${where} is ${usd(ck.expectMinor!)}: ${usd(ck.diffMinor)} too much. Fix a price or remove a line.`
    : ck.totalDiffMinor ? `The lines match the subtotal ${usd(ck.expectMinor!)}, but subtotal and tax make ${usd(ck.expectMinor! + (nums.taxMinor ?? 0))} and the total reads ${usd(nums.totalMinor!)}. Check the tax and total.`
    : ck.against === "subtotal" ? `✓ The lines add up to ${usd(ck.linesMinor)}, the receipt's subtotal${nums.taxMinor ? `. With ${usd(nums.taxMinor)} tax: ${usd(spend)}` : ""}${nums.totalMinor !== undefined ? ", its total" : ""}.`
    : `✓ The lines${nums.taxMinor ? ` and ${usd(nums.taxMinor)} tax` : ""} add up to ${usd(spend)}, the receipt's total.`;
  const set = (id: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const approve = () => {
    const out: ReceiptLine[] = lines.map((l) => ({ id: l.id, text: l.text.trim(), priceMinor: l.minor!, cls: l.cls.trim().slice(0, 30), ...(l.guessed ? { guessed: true as const } : {}) }));
    onApprove({ id: crypto.randomUUID(), at: new Date().toISOString(), ...(store.trim() ? { store: store.trim().slice(0, 60) } : {}), lines: out,
      ...(nums.subtotalMinor !== undefined ? { subtotalMinor: nums.subtotalMinor } : {}), ...(nums.taxMinor ? { taxMinor: nums.taxMinor } : {}),
      ...(nums.totalMinor !== undefined ? { totalMinor: nums.totalMinor } : {}), text: phase.text.slice(0, 8000) });
    setDone(`Receipt added: ${out.length} line${out.length === 1 ? "" : "s"}${nums.taxMinor ? " and tax" : ""}, ${usd(spend)} spent${store.trim() ? ` at ${store.trim().slice(0, 60)}` : ""}.`);
    setPhase({ kind: "idle" }); setRows([]);
  };
  const num = (label: string, v: string, on: (s: string) => void, id: string) => (
    <label className="receipt-num small">{label}<span className="action-price"><span aria-hidden="true">$</span>
      <input className="input" inputMode="decimal" value={v} aria-label={`Receipt ${label.toLowerCase()}`} data-testid={`receipt-${id}`} onChange={(e) => on(e.target.value)} /></span></label>);

  return (
    <div className="grid receipt-review" style={{ gap: 8 }} data-testid="receipt-review"
      onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") e.preventDefault(); }}>
      <p className="small muted" style={{ margin: 0 }}>Check each line, price and class against the receipt. Fix anything read wrong.</p>
      <label className="field small">Store<input className="input" value={store} maxLength={60} placeholder="Store name" data-testid="receipt-store" onChange={(e) => setStore(e.target.value)} /></label>
      {rows.length === 0 && <p className="small" style={{ margin: 0 }} data-testid="receipt-none">No prices were found on this photo. Try again flat, in good light, with the whole receipt in view, or add the lines here.</p>}
      <ul className="receipt-lines">{rows.map((r) => {
        const m = toMinor(r.price);
        return (
          <li key={r.id} className="receipt-line" data-testid="receipt-line">
            <input className="input" value={r.text} maxLength={120} aria-label="Line" data-testid="receipt-line-text" onChange={(e) => set(r.id, { text: e.target.value })} />
            <span className={`action-price${m === undefined || Number.isNaN(m) || m <= 0 ? " bad" : ""}`}><span aria-hidden="true">$</span>
              <input className="input" inputMode="decimal" value={r.price} aria-label={`Price of ${r.text}`} data-testid="receipt-line-price" onChange={(e) => set(r.id, { price: e.target.value })} /></span>
            {r.custom
              ? <input className="input receipt-class-new" value={r.cls} maxLength={30} placeholder="New class" aria-label={`Class of ${r.text}`} data-testid="receipt-line-class-new" onChange={(e) => set(r.id, { cls: e.target.value, guessed: false })} />
              : <select className="input" value={r.cls} aria-label={`Class of ${r.text}`} data-testid="receipt-line-class"
                onChange={(e) => set(r.id, e.target.value === "\u0000new" ? { cls: "", custom: true, guessed: false } : { cls: e.target.value, guessed: false })}>
                {[...new Set([...classes, r.cls])].map((c) => <option key={c} value={c}>{c}</option>)}
                <option value={"\u0000new"}>+ New class…</option>
              </select>}
            <button type="button" className="btn ghost action-del" aria-label={`Remove ${r.text}`} onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>✕</button>
          </li>);
      })}</ul>
      <button type="button" className="btn ghost" data-testid="receipt-add-line" onClick={() => setRows((rs) => [...rs, { id: crypto.randomUUID().slice(0, 8), text: "", price: "", cls: "Other", guessed: false }])}>+ Add a line</button>
      <div className="receipt-nums">{num("Subtotal", sub, setSub, "subtotal")}{num("Tax", tax, setTax, "tax")}{num("Total", total, setTotal, "total")}</div>
      <p className={`small receipt-check${ck.ok ? " good" : " warn"}`} style={{ margin: 0 }} data-testid="receipt-check" role="status">{note}</p>
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="btn primary" data-testid="receipt-approve" disabled={badRow || badNum || rows.length === 0} onClick={approve}>
          {ck.ok ? `Approve ${usd(spend)}` : `Approve ${usd(spend)} with the difference`}</button>
        <button type="button" className="btn ghost" data-testid="receipt-cancel" onClick={() => { setPhase({ kind: "idle" }); setRows([]); }}>Cancel</button>
      </div>
      {(badRow || badNum) && rows.length > 0 && <p className="small bad" style={{ margin: 0 }} data-testid="receipt-fix">Each line needs a name, a class and a price above $0.</p>}
    </div>
  );
}
