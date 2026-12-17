import { Tip } from "../components/Tip.tsx";
import { useState } from "react";
import { addSpent, windowDays, COST_KINDS, COSTS_TEMPLATE, readCosts, sniffImport, usd, type CostKind, type CostRow, type TimeWindow } from "@north/domain";
import { Modal } from "../components/ui.tsx";
import { readSort, sortCostsMessages } from "@north/ai";
import { useAssistant } from "../assistant/Assistant.tsx";

const short = (d: string) => (d ? new Date(`${d}T12:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");

/**
 * Slice 71: upload what you spent — a bank CSV or the NORTH template. Each cost goes to its window as Spent;
 * costs with no window wait for you to pick one. Nothing is saved until you tap Add.
 */
export function UploadCosts({ windows, onSave, onClose }: {
  windows: readonly TimeWindow[]; onSave: (next: TimeWindow[], added: number) => void; onClose: () => void;
}) {
  const wins = windows.filter((w) => w.level === "span" && w.budget?.on);
  const [rows, setRows] = useState<CostRow[] | null>(null);
  const [skipped, setSkipped] = useState(0);
  const [err, setErr] = useState("");
  const ai = useAssistant();
  const [suggested, setSuggested] = useState<Set<number>>(new Set());
  const [sorting, setSorting] = useState("");
  const read = async (f: File | undefined) => {
    if (!f) return;
    setErr("");
    const s = sniffImport(new Uint8Array(await f.arrayBuffer()), f.name);
    if (!s.ok) { setErr(s.reason); return; }
    const r = readCosts(s.text, windows);
    if (r.error) { setErr(r.error); setRows(null); return; }
    setRows(r.rows); setSkipped(r.skipped); setSuggested(new Set()); setSorting("");
  };
  const open = (r: CostRow) => !r.error && !r.duplicate;
  const unsure = (rows ?? []).map((r, i) => ({ r, i })).filter(({ r }) => open(r) && (!r.windowId || r.kind === "other"));
  /** Slice 75: the on-phone assistant suggests a window and kind for the rows NORTH could not place. */
  const sortWithAssistant = async () => {
    if (!rows || !unsure.length) return;
    if (!(await ai.ensure(`Sort ${unsure.length} cost${unsure.length === 1 ? "" : "s"} into windows and kinds? You check every suggestion before adding.`))) return;
    setSorting("Sorting on this phone…");
    try {
      const ask = unsure.map(({ r, i }) => ({ i, text: r.text, date: r.date, amount: r.amount }));
      const ws = wins.map((w) => { const d = windowDays(w); return { id: w.id, title: w.title, from: d[0]!, to: d.at(-1)!, where: w.where }; });
      const got = readSort(await ai.run(sortCostsMessages(ask, ws)), ask, ws);
      const touched = new Set<number>();
      const next = rows.map((r, k) => {
        const g = got.find((x) => x.i === k);
        if (!g) return r;
        const n = { ...r, windowId: r.windowId ?? g.windowId ?? undefined, kind: r.kind === "other" ? g.kind : r.kind };
        if (n.windowId !== r.windowId || n.kind !== r.kind) touched.add(k);
        return n;
      });
      setRows(next);
      setSuggested(touched);
      ai.record("sort", ask.length, touched.size, "Upload costs");
      setSorting(touched.size ? `${touched.size} suggestion${touched.size === 1 ? "" : "s"} from the on-phone assistant, marked ✨. Check them before adding.` : "The assistant had no confident suggestions. Pick these yourself.");
    } catch (e) { setSorting(e instanceof Error ? e.message : "The assistant could not sort these."); }
  };
  const template = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([COSTS_TEMPLATE], { type: "text/csv" }));
    a.download = "north-costs-template.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const set = (i: number, patch: Partial<CostRow>) => setRows((rs) => rs!.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const ok = (rows ?? []).filter((r) => r.windowId && !r.error && !r.duplicate);
  const none = (rows ?? []).filter((r) => !r.windowId && !r.error && !r.duplicate).length;
  const dups = (rows ?? []).filter((r) => r.duplicate).length;

  return (
    <Modal open onClose={onClose} title="Upload costs" className="upload-costs-dialog">
      <div className="upload-costs" data-testid="upload-costs">
        <p className="qh-row"><Tip id="ai-upload" label="Who sorts these?">The <b>📱 on-phone assistant</b> only sorts the rows NORTH could not place in a window. It works offline and you confirm each one. To <i>find</i> prices, use <b>Ask Claude</b>.</Tip></p>
        <p className="small muted">Your bank's CSV or the NORTH template. Each cost goes to its window as <b>Spent</b>. A cost names its window, or its date falls in one.</p>
        {wins.length === 0 && <p className="callout warn small">Make a window with a budget first; costs are added to windows that have one.</p>}
        <div className="controls">
          <label className="btn primary upload-pick">Choose a file<input type="file" accept=".csv,text/csv" data-testid="costs-file" onChange={(e) => void read(e.target.files?.[0])} hidden /></label>
          <button type="button" className="btn" data-testid="costs-template" onClick={template}>Download template</button>
        </div>
        {err && <p className="small warn-text" role="alert">{err}</p>}
        {rows && <>
          <p data-testid="costs-sum"><b>{rows.length} cost{rows.length === 1 ? "" : "s"}</b>
            <span className="small muted"> · {ok.length} with a window{none ? ` · ${none} need${none === 1 ? "s" : ""} a window` : ""}{dups ? ` · ${dups} already added` : ""}{skipped ? ` · ${skipped} money-in row${skipped === 1 ? "" : "s"} skipped` : ""}</span></p>
          {unsure.length > 0 && ai.askWhen.upload && !sorting && <div className="controls">
            <button type="button" className="btn" data-testid="costs-assistant" onClick={() => void sortWithAssistant()}>📱 Sort {unsure.length} with the on-phone assistant</button></div>}
          {sorting && <p className="small" role="status" data-testid="costs-assistant-msg">{sorting}</p>}
          <ul className="cost-rows">{rows.map((r, i) => (
            <li key={i} className={`cost-row${r.duplicate ? " dup" : ""}${r.error ? " bad" : ""}${!r.windowId && !r.error && !r.duplicate ? " needs" : ""}`} data-testid="cost-row">
              <div className="cost-row-h"><span className="grow"><b>{r.text || "—"}</b> <span className="small muted">{short(r.date)}</span>{suggested.has(i) && <span className="small sugg" data-testid="cost-row-suggested"> ✨ suggested</span>}</span><b>{usd(r.amount)}</b></div>
              {r.error ? <span className="small warn-text">{r.error}</span> : r.duplicate ? <span className="small muted">Already added · skipped</span> : (
                <div className="day-cost-row">
                  <select aria-label={`Window for ${r.text}`} data-testid="cost-row-window" value={r.windowId ?? ""} onChange={(e) => set(i, { windowId: e.target.value || undefined, day: undefined })}>
                    <option value="">Not a window cost</option>{wins.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}</select>
                  <select aria-label={`Kind for ${r.text}`} data-testid="cost-row-kind" value={r.kind} onChange={(e) => set(i, { kind: e.target.value as CostKind })}>
                    {COST_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select>
                </div>)}
            </li>))}</ul>
          <div className="controls">
            <button type="button" className="btn primary" data-testid="costs-add" disabled={!ok.length}
              onClick={() => { const r = addSpent(windows, ok, new Date().toISOString(), () => crypto.randomUUID()); onSave(r.windows, r.added); }}>
              Add {ok.length} cost{ok.length === 1 ? "" : "s"}</button>
            <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          </div>
        </>}
      </div>
    </Modal>
  );
}
