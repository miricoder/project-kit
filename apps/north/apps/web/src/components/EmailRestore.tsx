/**
 * Slice 85: restore windows from a file I emailed myself (design Em2A). Unlock the file with its password,
 * see what it would add before anything changes, then Add what's missing (never changes what is here) or
 * put the emailed version back after a confirm. Undo puts windows and plans back as they were. Only
 * windows and plans change: Compass, Forecast and settings are never touched.
 */
import { useRef, useState } from "react";
import { applyWindowsFile, dayLabel, previewWindowsFile, readWindowsFile, restoredLine, windowsFileReason, type PlanItem, type RestorePreview, type TimeWindow, type WindowsFile } from "@north/domain";
import { readArchive } from "@north/storage";
import type { Workspace } from "@north/test-fixtures";
import { useStore } from "../store.tsx";

const ROWS = 4;
const pad = (n: number) => String(n).padStart(2, "0");
/** "Sat 19 Dec, 10:30" in this device's time. */
function sentAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${dayLabel(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`)}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function RestoreWindows({ ws }: { ws: Workspace }) {
  const { dispatch } = useStore();
  const [pass, setPass] = useState(ws.cloud?.emailPass ?? "");
  const [picked, setPicked] = useState<{ name: string; sent: string; file: WindowsFile } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState<{ text: string; before: { windows: TimeWindow[]; planItems: PlanItem[] } } | null>(null);
  const [undone, setUndone] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const preview: RestorePreview | null = picked ? previewWindowsFile(ws, picked.file) : null;

  const pick = async (f: File) => {
    setErr(null); setPicked(null); setDone(null); setUndone(false); setConfirm(false);
    const r = await readArchive(new Uint8Array(await f.arrayBuffer()), pass);
    if (!r.ok) { setErr(windowsFileReason(r.reason)); return; }
    const w = readWindowsFile(r.data);
    if (!w.ok) { setErr(w.reason); return; }
    setPicked({ name: f.name, sent: sentAt(r.manifest.createdAt), file: w.file });
  };
  const run = (mode: "add" | "replace") => {
    if (!picked || !preview) return;
    const before = { windows: ws.windows ?? [], planItems: ws.planItems ?? [] };
    const next = applyWindowsFile(ws, picked.file, mode);
    dispatch({ type: "patch", patch: next });
    setDone({ text: restoredLine(preview, mode, preview.windowsHere), before });
    setPicked(null); setConfirm(false);
  };
  const undo = () => { if (!done) return; dispatch({ type: "patch", patch: done.before }); setDone(null); setUndone(true); };

  const shown = preview ? preview.rows.slice(0, ROWS) : [];
  const rest = preview ? preview.rows.slice(ROWS) : [];
  return (
    <div className="restore-email" data-testid="restore-email">
      <h3 id="restore-email-h">Restore windows from an email</h3>
      <p className="small muted">In Mail, tap the attached file and Save to Files. Then pick it here.</p>
      <label className="field">Password you chose when you sent it
        <input type="password" autoComplete="off" value={pass} onChange={(e) => setPass(e.target.value)} data-testid="restore-pass" /></label>
      <button type="button" className="btn" disabled={pass.length < 10} data-testid="restore-pick" onClick={() => input.current?.click()}>Pick the file</button>
      <input ref={input} type="file" accept=".north" hidden data-testid="restore-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void pick(f); }} />
      {err && <p role="alert" className="error" data-testid="restore-error">{err}</p>}

      {picked && preview && (
        <div className="restore-preview" data-testid="restore-preview">
          <b>Before anything changes</b>
          <p className="small muted" data-testid="restore-file-line">{picked.name}{picked.sent ? ` · sent ${picked.sent}` : ""} · checked, not changed since</p>
          <div className="restore-counts">
            <div><b data-testid="restore-count-windows">{preview.windowsToAdd}</b><span className="small muted">window{preview.windowsToAdd === 1 ? "" : "s"} to add</span></div>
            <div><b data-testid="restore-count-plans">{preview.plansToAdd}</b><span className="small muted">plan{preview.plansToAdd === 1 ? "" : "s"} to add</span></div>
            <div><b data-testid="restore-count-here">{preview.windowsHere}</b><span className="small muted">already here</span></div>
          </div>
          <ul className="restore-rows">
            {shown.map((r) => <li key={r.id} data-testid="restore-row"><span>{r.label}</span><span className={r.here ? "small muted" : "small pos"}>{r.here ? "Already here" : "Add"}</span></li>)}
            {rest.length > 0 && <li className="small muted" data-testid="restore-more">+ {rest.length} more{rest.every((r) => r.here) ? " already here" : ""}</li>}
          </ul>
          {preview.nothingNew
            ? <p className="small" role="status" data-testid="restore-nothing">Everything in this file is already here.</p>
            : <button type="button" className="btn primary" data-testid="restore-add" onClick={() => run("add")}>Add what&apos;s missing</button>}
          {preview.windowsHere > 0 && !confirm && <button type="button" className="btn ghost" data-testid="restore-replace" onClick={() => setConfirm(true)}>Replace with the emailed version…</button>}
          {confirm && (
            <div className="restore-confirm callout warn" role="alertdialog" aria-label="Replace with the emailed version" data-testid="restore-confirm">
              <p className="small">{preview.windowsHere} window{preview.windowsHere === 1 ? "" : "s"} and {preview.plansHere} plan{preview.plansHere === 1 ? "" : "s"} go back to how they were when you sent the email{picked.sent ? ` (${picked.sent})` : ""}. Changes you made to them since are lost. Nothing else changes, and Undo puts it back.</p>
              <div className="controls">
                <button type="button" className="btn danger" data-testid="restore-replace-go" onClick={() => run("replace")}>Replace</button>
                <button type="button" className="btn ghost" onClick={() => setConfirm(false)}>Cancel</button>
              </div>
            </div>
          )}
          <p className="small muted">Adding never changes a window that is already here.</p>
        </div>
      )}
      {done && (
        <div className="restore-done" role="status" data-testid="restore-done">
          <span className="pos">{done.text}</span>
          <button type="button" className="btn ghost" data-testid="restore-undo" onClick={undo}>Undo</button>
        </div>
      )}
      {undone && <p className="small" role="status" data-testid="restore-undone">Undone. Your windows and plans are as they were.</p>}
    </div>
  );
}
