/**
 * Slice 155 (FEAT-DS-001 PBI-5): Import Data Package.
 * Choose the zip (or one of its locked files) → type the export password → NORTH unlocks, checks and maps it,
 * shows what would change (new, already here, conflicts) → merge or replace → re-type the NORTH passphrase →
 * a safety copy is taken, the data comes in, and Undo puts everything back. The export password is never kept.
 */
import { useEffect, useRef, useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import { PACK_MAX_BYTES, unlockFile, unzipFiles, type PackPayload } from "@north/storage";
import { applyImport, checkImport, checkMapped, importSummary, planImport, type ConflictChoice, type ImportMode, type ImportPlan } from "@north/domain";
import { useStore } from "../store.tsx";
import { prettyDate, prettyTime } from "../time.ts";
import { Modal } from "./ui.tsx";
import { audit } from "./DataGraph.tsx";

/** Set by onboarding's "Start from a data package": Settings opens this dialog once the vault exists. */
export const IMPORT_FLAG = "north.import.open";
const STEPS = [
  { t: "Choose the package", s: "The zip, or any one of its locked files" },
  { t: "Unlock", s: "The password you chose when you exported it" },
  { t: "Check", s: "What is new, already here, or different" },
  { t: "Bring it in", s: "A safety copy is kept so you can undo" },
];
type Locked = { name: string; content: string };

async function readPicked(files: FileList): Promise<{ locked: Locked[]; error?: string }> {
  const locked: Locked[] = [];
  for (const f of Array.from(files)) {
    if (f.size > PACK_MAX_BYTES) return { locked: [], error: `${f.name} is too large for a NORTH data package.` };
    if (/\.zip$/i.test(f.name)) {
      const inside = unzipFiles(new Uint8Array(await f.arrayBuffer()));
      if (!inside) return { locked: [], error: `${f.name} is not a zip NORTH can read.` };
      locked.push(...inside.filter((x) => /\.html$/i.test(x.name)));
    } else if (/\.html?$/i.test(f.name)) locked.push({ name: f.name, content: await f.text() });
  }
  const north = locked.filter((x) => x.content.includes('id="north-pack"'));
  if (!north.length) return { locked: [], error: locked.length ? "This is not a NORTH data file. Choose the north-data zip, or one of the locked .html files inside it." : "Choose the north-data zip, or one of the locked .html files inside it." };
  return { locked: north };
}

export function ImportPackage({ ws }: { ws: Workspace }) {
  const { dispatch, checkPassphrase, safety } = useStore();
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<Locked[]>([]);
  const [pw, setPw] = useState(""), [show, setShow] = useState(false);
  const [payload, setPayload] = useState<PackPayload | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [mode, setMode] = useState<ImportMode>("merge");
  const [choices, setChoices] = useState<Record<string, ConflictChoice>>({});
  const [auth, setAuth] = useState(""), [typed, setTyped] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [undone, setUndone] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const reset = () => { setFiles([]); setPw(""); setShow(false); setPayload(null); setPlan(null); setMode("merge"); setChoices({}); setAuth(""); setTyped(""); setBusy(null); setErr(null); setDone(null); setUndone(false); };
  const close = () => { if (!busy) { setOpen(false); reset(); } };
  useEffect(() => {
    if (sessionStorage.getItem(IMPORT_FLAG) !== "1") return;
    sessionStorage.removeItem(IMPORT_FLAG);
    setOpen(true);
  }, []);

  const pick = async (list: FileList | null) => {
    reset();
    if (!list?.length) return;
    setBusy("Reading the files…");
    const r = await readPicked(list).catch(() => ({ locked: [] as Locked[], error: "Those files could not be read." }));
    setBusy(null);
    if (r.error) { setErr(r.error); return; }
    setFiles(r.locked);
  };
  const unlock = async () => {
    setErr(null); setBusy("Unlocking and checking…");
    let reason = "Wrong password, or the file was changed.";
    for (const f of files) {                    // every locked file carries the full data set; the first that opens is enough
      const r = await unlockFile(f.content, pw).catch(() => ({ ok: false as const, reason: "This NORTH data file is damaged." }));
      if (!r.ok) { reason = r.reason; continue; }
      const bad = checkImport(r.payload.data);
      if (bad) { reason = bad; break; }
      setPw("");                                // the export password is never kept
      setPayload(r.payload);
      const p = planImport(ws as never, r.payload.data);
      setPlan(p);
      setMode(p.hasData ? "merge" : "replace");
      setBusy(null);
      return;
    }
    setBusy(null); setErr(reason);
    audit("Import: could not unlock the package", "device", false);
  };
  const go = async () => {
    if (!payload || !plan) return;
    setErr(null); setBusy("Checking your passphrase…");
    if (!(await checkPassphrase(auth))) { setBusy(null); setErr("That is not your NORTH passphrase."); audit("Import: wrong passphrase", "device", false); return; }
    const next = applyImport(ws as never, payload.data, mode, choices) as unknown as Workspace;
    const broken = checkMapped(next as never);
    if (broken) { setBusy(null); setErr(broken); audit("Import: the package did not fit", "device", false); return; }
    setBusy("Keeping a safety copy…");
    if (!(await safety.keep())) { setBusy(null); setErr("NORTH could not keep a safety copy first, so nothing was changed."); return; }
    setBusy("Bringing your data in…");
    dispatch({ type: "replace-workspace", ws: next });
    const line = importSummary(plan, mode);
    audit("Imported a data package", "device", true, line);
    setAuth(""); setBusy(null); setDone(line);
  };
  const undo = async () => {
    setBusy("Putting it back…");
    const e = await safety.restore("before-restore");
    setBusy(null);
    if (e) { setErr(e); return; }
    audit("Undid the import", "device");
    setUndone(true);
  };

  const step = done ? 5 : plan ? 4 : files.length ? 2 : 1;      // steps before this one are done
  const needsReplaceWord = mode === "replace" && plan?.hasData;
  const canGo = !!plan && auth.length > 0 && (!needsReplaceWord || typed.trim().toUpperCase() === "REPLACE") && !busy;
  const when = payload ? `${prettyDate(payload.createdAt.slice(0, 10))} ${prettyTime(payload.createdAt)}` : "";

  return (<>
    <button type="button" className="btn imp-open" data-testid="imp-open" onClick={() => setOpen(true)}>
      <span aria-hidden="true">⤓</span> <span><b>Import a data package</b><span className="small">Bring back data you exported from NORTH</span></span></button>
    <Modal open={open} onClose={close} title="Import data package" className="kd-dialog imp-dialog">
      <p className="kd-tag">Bring a NORTH export into this workspace. <b>Nothing changes until you confirm.</b></p>
      <div className="kd-grid" data-testid="imp-dialog">
        <div className="grid" style={{ gap: 10 }}>
          {!done && (<>
            <label className="field">Package files
              <input ref={fileRef} type="file" accept=".zip,.html,application/zip,text/html" multiple data-testid="imp-file" disabled={!!busy} onChange={(e) => { void pick(e.target.files); }} />
            </label>
            {files.length > 0 && <ul className="small imp-files" data-testid="imp-files">{files.map((f) => <li key={f.name}>🔒 {f.name}</li>)}</ul>}
            {files.length > 0 && !plan && (<>
              <label className="field">Export password
                <span className="kd-pw">
                  <input type={show ? "text" : "password"} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="off" data-testid="imp-pass" placeholder="The password you chose when you exported" />
                  <button type="button" className="btn ghost" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow((s) => !s)}>{show ? "🙈" : "👁"}</button>
                </span>
              </label>
              <button type="button" className="btn primary" data-testid="imp-unlock" disabled={!pw || !!busy} onClick={() => void unlock()}>Unlock and check</button>
            </>)}
          </>)}
          {plan && payload && !done && (
            <div className="imp-preview" data-testid="imp-preview">
              <p className="small">Exported {when} · <b data-testid="imp-total">{plan.totals.incoming}</b> records</p>
              <table className="imp-table">
                <thead><tr><th scope="col">Kind</th><th scope="col"><span className="imp-long">In package</span><span className="imp-short" aria-hidden="true">In</span></th><th scope="col">New</th><th scope="col"><span className="imp-long">Already here</span><span className="imp-short" aria-hidden="true">Same</span></th><th scope="col"><span className="imp-long">Different</span><span className="imp-short" aria-hidden="true">Diff</span></th></tr></thead>
                <tbody>{plan.collections.map((c) => (
                  <tr key={c.key} data-testid={`imp-row-${c.key}`}><th scope="row">{c.label}</th><td>{c.incoming}</td><td>{c.added}</td><td>{c.same}</td><td className={c.conflicts ? "neg" : ""}>{c.conflicts}</td></tr>))}</tbody>
              </table>
              {plan.hasData && (
                <fieldset className="imp-mode"><legend className="small muted">This workspace already has data</legend>
                  <label className="check"><input type="radio" name="imp-mode" data-testid="imp-mode-merge" checked={mode === "merge"} onChange={() => setMode("merge")} /> Merge: add what is new, decide on what differs</label>
                  <label className="check"><input type="radio" name="imp-mode" data-testid="imp-mode-replace" checked={mode === "replace"} onChange={() => setMode("replace")} /> Replace everything with the package</label>
                </fieldset>)}
              {mode === "merge" && plan.collections.filter((c) => c.conflicts > 0).map((c) => (
                <div key={c.key} className="imp-conflict" data-testid={`imp-conflict-${c.key}`}>
                  <p className="small"><b>{c.label}</b>: {c.conflicts} record{c.conflicts === 1 ? "" : "s"} differ{c.conflicts === 1 ? "s" : ""}</p>
                  <ul className="small muted">{c.examples.map((x) => <li key={x.id}>Here: “{x.mine}” · Package: “{x.package}”</li>)}</ul>
                  <label className="field small">Keep
                    <select value={choices[c.key] ?? "mine"} data-testid={`imp-choice-${c.key}`} onChange={(e) => setChoices((m) => ({ ...m, [c.key]: e.target.value as ConflictChoice }))}>
                      <option value="mine">Keep what is here</option><option value="package">Use the package</option>
                    </select></label>
                </div>))}
            </div>)}
          {done && (
            <div className="imp-done" data-testid="imp-done">
              <p role="status" className="pos"><b>{undone ? "The import was undone. Your data is as it was." : "Imported."}</b> {!undone && done}.</p>
              {!undone && <p className="small muted">The data graph and every tab now show it. A safety copy from just before is kept on this device.</p>}
              {!undone && <button type="button" className="btn" data-testid="imp-undo" disabled={!!busy} onClick={() => void undo()}>Undo the import</button>}
              <button type="button" className="btn primary" data-testid="imp-close" onClick={close}>Done</button>
            </div>)}
        </div>
        <div>
          <h3 className="kd-h">Steps</h3>
          <ol className="kd-steps" data-testid="imp-steps">
            {STEPS.map((s, k) => (
              <li key={s.t} className={k + 1 < step ? "ok" : ""} data-testid={`imp-step-${k + 1}`}>
                <span className="kd-n" aria-hidden="true">{k + 1 < step ? "✓" : k + 1}</span>
                <span><b>{s.t}</b><span className="small muted">{s.s}</span></span>
              </li>))}
          </ol>
          {plan && !done && (<>
            <h3 className="kd-h">Confirm</h3>
            {needsReplaceWord && <label className="field">Type REPLACE<input value={typed} onChange={(e) => setTyped(e.target.value)} data-testid="imp-type" autoComplete="off" /></label>}
            <label className="field">Your NORTH passphrase<input type="password" value={auth} onChange={(e) => setAuth(e.target.value)} autoComplete="current-password" data-testid="imp-auth" /></label>
            <div className="controls">
              <button type="button" className="btn" onClick={close} disabled={!!busy}>Cancel</button>
              <button type="button" className="btn primary" data-testid="imp-go" disabled={!canGo} onClick={() => void go()}>{mode === "replace" ? "Replace and import" : "Import"}</button>
            </div>
          </>)}
          {busy && <p role="status" className="small" data-testid="imp-busy"><span className="imp-spin" aria-hidden="true" /> {busy}</p>}
          {err && <p role="alert" className="error" data-testid="imp-err">{err}</p>}
          <p className="small muted">The export password is used only to open the files and is never kept.</p>
        </div>
      </div>
    </Modal>
  </>);
}
