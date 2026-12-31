/**
 * Slices 97–99: the owner's data on this device. How much NORTH stores and where (97), every
 * record readable and as it sits on the phone (98), and keeping or removing records by date with
 * a preview and undo (99). Lives in Settings → Data & privacy.
 */
import { useCallback, useEffect, useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import { CLEAN_KINDS, addDays, fmtBytes, goalDay, kindLabel, kindOf, planClean, planDay, redact, sizeByKind, type CleanKind, type CleanResult } from "@north/domain";
import type { VaultInspect } from "@north/storage";
import { useStore } from "../store.tsx";
import { Modal } from "./ui.tsx";
import { todayISO } from "../time.ts";
import { scrollToWhenReady } from "../scrollTo.ts";

interface Estimate { usage?: number; quota?: number }
type Persist = "yes" | "no" | "unknown";

/** Where the browser keeps NORTH's database on this kind of device, in plain words. */
export function whereStored(): { device: string; place: string; clears: string } {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  const home = typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && typeof navigator !== "undefined" && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  if (ios && home) return { device: "iPhone · NORTH on the Home Screen", place: "NORTH's own storage space on this iPhone, kept apart from Safari", clears: "Deleting the NORTH icon from the Home Screen removes it." };
  if (ios) return { device: "iPhone · Safari", place: "Safari's website data on this iPhone, under this site", clears: "Settings → Safari → Clear History and Website Data removes it." };
  if (android) return { device: `Android · ${home ? "NORTH installed as an app" : "Chrome"}`, place: "Chrome's private app storage on this phone, under this site", clears: "Clearing Chrome's data, or this site's storage, removes it." };
  return { device: home ? "Computer · NORTH installed as an app" : "Computer · web browser", place: "This browser's private storage on this computer, under this site", clears: "Clearing this site's data in the browser removes it." };
}

export function StorageCard({ ws }: { ws: Workspace }) {
  const { inspectVault } = useStore();
  const [info, setInfo] = useState<VaultInspect | null>(null);
  const [est, setEst] = useState<Estimate | null>(null);
  const [persist, setPersist] = useState<Persist>("unknown");
  const [open, setOpen] = useState<null | "browse" | "clean">(null);
  const [note, setNote] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    setInfo(await inspectVault());
    try { setEst(navigator.storage?.estimate ? await navigator.storage.estimate() : {}); } catch { setEst({}); }
    try { setPersist(navigator.storage?.persisted ? ((await navigator.storage.persisted()) ? "yes" : "no") : "unknown"); } catch { setPersist("unknown"); }
  }, [inspectVault]);
  // Re-count after every save (ws changes) so the numbers follow what is on the phone.
  useEffect(() => { const t = setTimeout(() => { void refresh(); }, 400); return () => clearTimeout(t); }, [ws, refresh]);
  const ask = async () => {
    try {
      const ok = navigator.storage?.persist ? await navigator.storage.persist() : false;
      setPersist(ok ? "yes" : "no");
      setNote(ok ? "Done. This phone will not clear NORTH's data on its own to free up space." : "This browser did not allow it yet. Adding NORTH to the Home Screen and using it often usually lets it. Keep a backup either way.");
    } catch { setNote("This browser does not offer that setting. Keep a backup."); }
  };
  const where = whereStored();
  const mine = info ? info.records.reduce((s, r) => s + r.bytes, 0) : 0;
  const kinds = info ? sizeByKind(info.records) : [];
  return (
    <div className="storage-card" id="storage-card" data-testid="storage-card" aria-labelledby="store-h">
      <h3 id="store-h">Storage on this device</h3>
      <div className="storage-big">
        <b data-testid="storage-records">{info ? fmtBytes(mine) : "…"}</b>
        <span className="small muted">your data · {info ? `${info.records.length} encrypted records` : "counting"}{info?.outbox ? ` · ${info.outbox} change${info.outbox === 1 ? "" : "s"} waiting to sync (${fmtBytes(info.outboxBytes)})` : ""}</span>
      </div>
      <p className="small muted" data-testid="storage-total">{est?.usage !== undefined
        ? <>NORTH uses <b>{fmtBytes(est.usage)}</b> on this device in all, with the app itself saved for offline use{est.quota ? <> · {fmtBytes(est.quota)} allowed</> : null}.</>
        : "This browser does not report NORTH's total size."}</p>
      {kinds.length > 0 && <ul className="storage-kinds" aria-label="Your data by kind">
        {kinds.slice(0, 4).map((k) => <li key={k.kind}><span>{k.label}</span><span className="muted">{k.count} · {fmtBytes(k.bytes)}</span></li>)}
      </ul>}
      <dl className="storage-where" data-testid="storage-where">
        <dt>Device</dt><dd>{where.device}</dd>
        <dt>Where</dt><dd>{where.place} (<code>{typeof location !== "undefined" ? location.host : ""}</code>), in a browser database called <code>north-vault</code>. Only NORTH can open it; other apps and sites cannot.</dd>
        <dt>Locked</dt><dd>Every record is encrypted with your passphrase (AES-256-GCM). The passphrase is never stored.</dd>
        <dt>Removed by</dt><dd>{where.clears}</dd>
        <dt>Safe from clean-up</dt><dd data-testid="storage-persist">{persist === "yes" ? <span className="pos">Yes, this device will not clear it on its own</span> : persist === "no" ? <span className="warn-text">Not yet: the device may clear it if space runs very low</span> : "Not reported by this browser"}</dd>
      </dl>
      {persist === "no" && <button type="button" className="btn" data-testid="storage-persist-ask" onClick={() => void ask()}>Protect my data from clean-up</button>}
      {note && <p className="small" role="status" data-testid="storage-note">{note}</p>}
      <div className="controls">
        <button type="button" className="btn primary" data-testid="mydata-open" onClick={() => setOpen("browse")}>Open my data</button>
        <button type="button" className="btn" data-testid="clean-open" onClick={() => setOpen("clean")}>Keep or remove by date…</button>
      </div>
      {open === "browse" && info && <DataBrowser ws={ws} info={info} onClose={() => setOpen(null)} />}
      {open === "clean" && <CleanSheet ws={ws} onClose={() => setOpen(null)} />}
    </div>
  );
}

// ------------------------------------------------------------------ slice 98: every record, readable and as stored
type Row = { id: string; bytes: number; title: string; day?: string };
function describe(ws: Workspace, id: string, bytes: number): Row {
  const kind = kindOf(id);
  if (kind.startsWith("doc/")) return { id, bytes, title: kindLabel(kind) };
  const list = (ws as unknown as Record<string, unknown>)[kind];
  const item = Array.isArray(list) ? (list as Array<Record<string, unknown>>).find((x) => x.id === id.slice(kind.length + 1)) : undefined;
  if (!item) return { id, bytes, title: id.slice(kind.length + 1) };
  const s = (k: string) => (typeof item[k] === "string" ? (item[k] as string) : undefined);
  const title = s("text") ?? s("title") ?? s("name") ?? s("payee") ?? s("category") ?? (kind === "presence" ? `${s("from")} to ${s("to")} · ${s("zone")}` : id.slice(kind.length + 1));
  const day = kind === "planItems" ? planDay(item as never) : kind === "goals" ? goalDay(item as never) : s("date") ?? s("to") ?? s("createdAt")?.slice(0, 10);
  return { id, bytes, title, ...(day ? { day } : {}) };
}
function valueOf(ws: Workspace, id: string): unknown {
  const kind = kindOf(id);
  const w = ws as unknown as Record<string, unknown>;
  if (kind.startsWith("doc/")) return w[kind.slice(4)];
  const list = w[kind];
  return Array.isArray(list) ? (list as Array<{ id: string }>).find((x) => x.id === id.slice(kind.length + 1)) : undefined;
}

function DataBrowser({ ws, info, onClose }: { ws: Workspace; info: VaultInspect; onClose: () => void }) {
  const { storedRecord } = useStore();
  const [kind, setKind] = useState<string | null>(null);
  const [rec, setRec] = useState<string | null>(null);
  const [view, setView] = useState<"readable" | "stored">("readable");
  const [raw, setRaw] = useState<unknown>(null);
  const [more, setMore] = useState(60);
  useEffect(() => { if (rec && view === "stored") void storedRecord(rec).then(setRaw); }, [rec, view, storedRecord]);
  const kinds = sizeByKind(info.records);
  const rows = kind ? info.records.filter((r) => kindOf(r.id) === kind).map((r) => describe(ws, r.id, r.bytes)).sort((a, b) => (b.day ?? "").localeCompare(a.day ?? "")) : [];
  const title = rec ? describe(ws, rec, 0).title : kind ? kindLabel(kind) : "My data on this device";
  const back = () => { if (rec) { setRec(null); setRaw(null); setView("readable"); } else setKind(null); };
  return (
    <Modal open onClose={onClose} title={title} className="mydata-sheet">
      <div className="mydata" data-testid="mydata">
        {(kind || rec) && <button type="button" className="btn ghost" data-testid="mydata-back" onClick={back}>‹ Back</button>}
        {!kind && <>
          <p className="small muted">Everything NORTH keeps on this device, by kind. Tap one to see its records.</p>
          <ul className="mydata-list">
            {kinds.map((k) => <li key={k.kind}><button type="button" className="mydata-row" data-testid="mydata-kind" onClick={() => { setKind(k.kind); setMore(60); }}>
              <span className="grow"><b>{k.label}</b></span><span className="small muted">{k.count} · {fmtBytes(k.bytes)}</span><span aria-hidden="true">›</span></button></li>)}
          </ul>
        </>}
        {kind && !rec && <>
          <p className="small muted">{rows.length} record{rows.length === 1 ? "" : "s"}, newest first. Tap one to read it, or to see it exactly as it is stored.</p>
          <ul className="mydata-list">
            {rows.slice(0, more).map((r) => <li key={r.id}><button type="button" className="mydata-row" data-testid="mydata-record" onClick={() => setRec(r.id)}>
              <span className="grow">{r.title}{r.day && <span className="small muted"> · {r.day}</span>}</span><span className="small muted">{fmtBytes(r.bytes)}</span><span aria-hidden="true">›</span></button></li>)}
          </ul>
          {rows.length > more && <button type="button" className="btn ghost" onClick={() => setMore(more + 60)}>Show {Math.min(60, rows.length - more)} more</button>}
        </>}
        {rec && <>
          <div className="seg" role="tablist" aria-label="How to show this record">
            <button type="button" role="tab" aria-selected={view === "readable"} data-testid="mydata-readable" onClick={() => setView("readable")}>Readable</button>
            <button type="button" role="tab" aria-selected={view === "stored"} data-testid="mydata-stored" onClick={() => setView("stored")}>As stored on this device</button>
          </div>
          {view === "readable"
            ? <><p className="small muted">Unlocked with your passphrase, on this screen only. Keys and passwords stay hidden.</p>
              <pre className="mydata-pre" data-testid="mydata-json">{JSON.stringify(redact(valueOf(ws, rec)), null, 2)}</pre></>
            : <><p className="small muted">This is what the device itself holds: record <code>{rec}</code> in <code>north-vault</code>. Without your passphrase it is unreadable.</p>
              <pre className="mydata-pre" data-testid="mydata-raw">{raw ? storedView(raw as { id: string; v: number; iv: string; ct: string; ver?: number }) : "Loading…"}</pre></>}
        </>}
      </div>
    </Modal>
  );
}
const storedView = (r: { id: string; v: number; iv: string; ct: string; ver?: number }) =>
  JSON.stringify({ id: r.id, version: r.ver ?? 1, iv: r.iv, ciphertext: r.ct.length > 240 ? `${r.ct.slice(0, 240)}… (${r.ct.length} characters)` : r.ct }, null, 2);

// ------------------------------------------------------------------ slice 99: keep or remove by date
const PRESETS: Array<{ id: string; label: string; days: number }> = [
  { id: "y1", label: "Older than 1 year", days: 365 }, { id: "m6", label: "Older than 6 months", days: 182 }, { id: "d30", label: "Older than 30 days", days: 30 },
];
function CleanSheet({ ws, onClose }: { ws: Workspace; onClose: () => void }) {
  const { dispatch } = useStore();
  const today = todayISO();
  const [kinds, setKinds] = useState<CleanKind[]>(["plans", "windows", "costs"]);
  const [mode, setMode] = useState<"remove" | "keep">("remove");
  const [preset, setPreset] = useState("y1");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState(addDays(today, -365));
  const [includeToday, setIncludeToday] = useState(false);
  const [done, setDone] = useState<{ total: number; undo: Partial<Workspace> } | null>(null);
  const pick = (id: string) => { setPreset(id); const p = PRESETS.find((x) => x.id === id); if (p) { setFrom(""); setTo(addDays(today, -p.days)); } };
  const data = { planItems: ws.planItems, windows: ws.windows, goals: ws.goals, transactions: ws.transactions, presence: ws.presence, assistant: ws.assistant };
  const r: CleanResult = planClean(data, { kinds, from, to, mode, includeToday, today });
  const synced = !!ws.cloud?.syncId;
  const apply = () => {
    const undo = Object.fromEntries(Object.keys(r.patch).map((k) => [k, (ws as unknown as Record<string, unknown>)[k]])) as Partial<Workspace>;
    dispatch({ type: "patch", patch: r.patch as never });
    setDone({ total: r.total, undo });
  };
  const period = `${from ? `from ${from}` : "from the start"} ${to ? `to ${to}` : "on"}`;
  return (
    <Modal open onClose={onClose} title="Keep or remove by date">
      <div className="clean" data-testid="clean-sheet">
        {done ? <>
          <p role="status" data-testid="clean-done">Removed {done.total} record{done.total === 1 ? "" : "s"}.{synced ? " Your other devices get the same change at the next sync." : ""}</p>
          <div className="controls">
            <button type="button" className="btn" data-testid="clean-undo" onClick={() => { dispatch({ type: "patch", patch: done.undo as never }); setDone(null); }}>Undo</button>
            <button type="button" className="btn primary" onClick={onClose}>Done</button>
          </div>
        </> : <>
          <fieldset className="clean-kinds"><legend className="small muted">What</legend>
            {CLEAN_KINDS.map((k) => <label key={k.kind} className="check"><input type="checkbox" checked={kinds.includes(k.kind)} data-testid={`clean-kind-${k.kind}`}
              onChange={(e) => setKinds(e.target.checked ? [...kinds, k.kind] : kinds.filter((x) => x !== k.kind))} /><span className="clean-kind-text">{k.label}<span className="small muted">by {k.dated}</span></span></label>)}
          </fieldset>
          <fieldset className="clean-kinds"><legend className="small muted">When</legend>
            <div className="chips">{[...PRESETS, { id: "custom", label: "Pick dates", days: 0 }].map((p) => (
              <button key={p.id} type="button" className="chip" aria-pressed={preset === p.id} data-testid={`clean-preset-${p.id}`} onClick={() => pick(p.id)}>{p.label}</button>))}</div>
            {preset === "custom" && <div className="clean-dates">
              <label className="field">From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} data-testid="clean-from" /></label>
              <label className="field">To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} data-testid="clean-to" /></label>
            </div>}
            <label className="check"><input type="radio" name="clean-mode" checked={mode === "remove"} onChange={() => setMode("remove")} data-testid="clean-mode-remove" /> Remove what is in this period</label>
            <label className="check"><input type="radio" name="clean-mode" checked={mode === "keep"} onChange={() => setMode("keep")} data-testid="clean-mode-keep" /> Keep only this period, remove the rest</label>
          </fieldset>
          <div className="clean-preview" data-testid="clean-preview" aria-live="polite">
            <b>{r.total ? `${r.total} record${r.total === 1 ? "" : "s"} would be removed` : "Nothing would be removed"}</b> <span className="small muted">({mode === "remove" ? "in" : "outside"} {period})</span>
            {CLEAN_KINDS.filter((k) => r.counts[k.kind]).map((k) => <div key={k.kind} className="small" data-testid="clean-count"><b>{r.counts[k.kind]}</b> {k.label.toLowerCase()}{r.samples[k.kind]?.length ? <span className="muted"> · e.g. {r.samples[k.kind]!.join("; ")}</span> : null}</div>)}
            {r.heldToday > 0 && <p className="small" data-testid="clean-held">{r.heldToday} record{r.heldToday === 1 ? " is" : "s are"} from today or later and stay{r.heldToday === 1 ? "s" : ""}.</p>}
            {(r.heldToday > 0 || includeToday) && <label className="check"><input type="checkbox" checked={includeToday} onChange={(e) => setIncludeToday(e.target.checked)} data-testid="clean-include-today" /> Also remove records from today and later</label>}
          </div>
          {r.total > 0 && <p className="small callout" data-testid="clean-warn">This removes them from this device{synced ? " and, at the next sync, from your other devices" : ""}. Undo works until you close this sheet. <button type="button" className="linkish" onClick={() => { onClose(); scrollToWhenReady("backup-box"); }}>Download an encrypted backup first</button>.</p>}
          <div className="controls">
            <button type="button" className="btn danger" disabled={!r.total} data-testid="clean-apply" onClick={apply}>{r.total ? `Remove ${r.total} record${r.total === 1 ? "" : "s"}` : "Remove"}</button>
            <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          </div>
        </>}
      </div>
    </Modal>
  );
}
