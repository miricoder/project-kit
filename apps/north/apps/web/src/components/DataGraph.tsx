/**
 * Slice 153 (FEAT-DS-001 PBI-1, PBI-2, PBI-6): Data storage as a graph. The current workspace sits in
 * the middle; every place NORTH keeps the owner's data is a node around it, and each link shows its
 * state. Tapping a node opens its panel (a side panel on a computer, a bottom sheet on a phone) with a
 * summary and what can be done there: sync now, use that copy on this device, disconnect. Every action
 * is written to the data audit log on this device.
 */
import { useEffect, useMemo, useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import { SYNC_COLLECTIONS } from "@north/storage";
import { AUDIT_KEY, EDGE_LABEL, addAudit, buildGraph, fmtBytes, parseAudit, sinceText, type AuditEntry, type DataNode, type DataNodeKind, type EdgeState } from "@north/domain";
import { useStore } from "../store.tsx";
import { deviceName, linkDevice, remoteCopy, syncNow, syncOnce, useSyncState } from "../devicesync.ts";
import { scrollToWhenReady } from "../scrollTo.ts";
import { prettyDate, prettyTime } from "../time.ts";
import { Modal } from "./ui.tsx";
import { KillTheData, WipeSource } from "./KillTheData.tsx";
import { ImportPackage } from "./ImportPackage.tsx";

export const LAST_BACKUP_KEY = "north.backup.last";
const ls = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode: the log lives for this visit */ } },
};

let auditMem: AuditEntry[] | null = null;
const auditListeners = new Set<() => void>();
export function readAudit(): AuditEntry[] { return (auditMem ??= parseAudit(ls.get(AUDIT_KEY))); }
/** Kill The Data: forget every earlier line (the next one starts a fresh log). */
export function clearAudit() { auditMem = []; ls.set(AUDIT_KEY, "[]"); auditListeners.forEach((l) => l()); }
/** Adds one line to the data audit log. Never holds record contents: only what was done, where and when. */
export function audit(action: string, node: AuditEntry["node"], ok = true, detail?: string) {
  auditMem = addAudit(readAudit(), { at: new Date().toISOString(), action, node, ok, ...(detail ? { detail } : {}) });
  ls.set(AUDIT_KEY, JSON.stringify(auditMem));
  auditListeners.forEach((l) => l());
}
function useAudit(): AuditEntry[] {
  const [, bump] = useState(0);
  useEffect(() => { const l = () => bump((n) => n + 1); auditListeners.add(l); return () => { auditListeners.delete(l); }; }, []);
  return readAudit();
}
/** Called after an encrypted backup is saved, so the Backup node knows its date. */
export function noteBackup() { ls.set(LAST_BACKUP_KEY, new Date().toISOString()); audit("Saved an encrypted backup", "backup"); }

const ICON: Record<DataNodeKind | "center", string> = { center: "⬢", device: "📱", server: "☁", other: "💻", backup: "🗄", shared: "👥" };
/** Where each node sits around the middle, in percent of the graph box. */
const POS: Record<DataNodeKind, { x: number; y: number }> = {
  device: { x: 17, y: 22 }, server: { x: 83, y: 22 }, other: { x: 83, y: 78 }, backup: { x: 50, y: 15 }, shared: { x: 17, y: 78 },
};
const CENTER = { x: 50, y: 58 };

function countRecords(ws: Workspace): number {
  const w = ws as unknown as Record<string, unknown>;
  return SYNC_COLLECTIONS.reduce((n, c) => n + ((w[c] as unknown[] | undefined) ?? []).length, 0);
}

export function DataGraph({ ws }: { ws: Workspace }) {
  const { dispatch, online, safety } = useStore();
  const sync = useSyncState();
  const log = useAudit();
  const [remote, setRemote] = useState<{ at: string | null; device: string | null } | null>(null);
  const [pick, setPick] = useState<DataNodeKind | "workspace" | null>(null);
  const [zoom, setZoom] = useState(1);
  const [ask, setAsk] = useState<"switch" | "disconnect" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [undo, setUndo] = useState(false);
  const [wipe, setWipe] = useState<"device" | "server" | null>(null);
  const key = ws.cloud?.key, linked = !!(key && ws.cloud?.syncId);
  const apply = (next: Workspace) => dispatch({ type: "remote", ws: next });

  useEffect(() => {
    if (!key || !online) return;
    let live = true;
    void remoteCopy(key).then((r) => { if (live && r) setRemote({ at: r.at, device: r.device }); });
    return () => { live = false; };
  }, [key, online, sync.rev]);

  const bytes = useMemo(() => new Blob([JSON.stringify(ws)]).size, [ws]);
  const records = useMemo(() => countRecords(ws), [ws]);
  const now = new Date().toISOString();
  const g = buildGraph({
    now, deviceName: deviceName(), records, bytes, linked, hasKey: !!key, online,
    sync: { busy: sync.busy, at: sync.at, error: sync.error }, remote: remote ?? (sync.from ? { at: sync.at, device: sync.from } : null),
    lastBackup: ls.get(LAST_BACKUP_KEY),
  });
  const node = pick && pick !== "workspace" ? g.nodes.find((n) => n.id === pick)! : null;
  const close = () => { setPick(null); setMsg(null); };

  // Esc closes the panel; arrow keys move between nodes when the graph has focus.
  useEffect(() => {
    if (!pick) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !ask) close(); };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [pick, ask]); // eslint-disable-line react-hooks/exhaustive-deps

  const forceSync = async () => {
    setMsg(null);
    await syncOnce(() => ws, apply);
    const { error } = syncNow();
    audit("Synced now", "server", !error, error ?? undefined);
    setMsg(error ? { ok: false, text: error } : { ok: true, text: "Synced. This device and your server copy match." });
  };
  const doSwitch = async () => {
    setAsk(null);
    await safety.keep();
    const err = await linkDevice(ws, "replace", apply);
    audit("Switched to the server copy", "server", !err, err ?? undefined);
    if (err) { setMsg({ ok: false, text: err }); return; }
    setUndo(true);
    setMsg({ ok: true, text: "This device now shows your server copy. Your previous data was kept on this device." });
  };
  const doUndo = async () => {
    const err = await safety.restore("before-restore");
    audit("Undid the switch", "device", !err, err ?? undefined);
    setUndo(false);
    setMsg(err ? { ok: false, text: err } : { ok: true, text: "Back to the data this device had before the switch." });
  };
  const doDisconnect = () => {
    setAsk(null);
    const { syncId: _gone, ...rest } = ws.cloud!;
    dispatch({ type: "patch", patch: { cloud: rest } });
    audit("Disconnected this device from the server", "server");
    setMsg({ ok: true, text: "Disconnected. Nothing was deleted on your server; link again any time in Sync and devices." });
  };
  const goTo = (id: string, what: string, n: DataNodeKind) => { audit(`Opened ${what}`, n); scrollToWhenReady(id); };

  return (
    <section className="card dg" aria-labelledby="data-h" data-testid="data-graph">
      <div className="dg-head">
        <div>
          <h2 id="data-h">Data storage</h2>
          <p className="small muted">Every place your data lives. Tap one to see it or manage it.</p>
        </div>
        <span className={`dg-live st-${g.status}`} data-testid="dg-status"><i aria-hidden="true" />{g.statusLine}</span>
      </div>
      <div className={`dg-body${pick ? " open" : ""}`}>
        <div className="dg-canvas" data-testid="dg-canvas">
          <div className="dg-zoom" role="group" aria-label="Zoom the graph">
            <button type="button" className="btn ghost" aria-label="Zoom out" disabled={zoom <= 0.7} onClick={() => setZoom((z) => Math.max(0.7, +(z - 0.15).toFixed(2)))}>−</button>
            <button type="button" className="btn ghost" aria-label="Fit the graph" disabled={zoom === 1} onClick={() => setZoom(1)}>⤢</button>
            <button type="button" className="btn ghost" aria-label="Zoom in" disabled={zoom >= 1.45} onClick={() => setZoom((z) => Math.min(1.45, +(z + 0.15).toFixed(2)))}>+</button>
          </div>
          <div className="dg-stage" style={{ transform: `scale(${zoom})` }}>
            <svg className="dg-edges" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {g.nodes.map((n) => (
                <line key={n.id} x1={CENTER.x} y1={CENTER.y} x2={POS[n.id].x} y2={POS[n.id].y} className={`dg-edge e-${n.edge}`} vectorEffect="non-scaling-stroke" />))}
            </svg>
            {g.nodes.map((n) => (
              <span key={n.id} className={`dg-pill e-${n.edge}`} style={{ left: `${(CENTER.x + POS[n.id].x) / 2}%`, top: `${(CENTER.y + POS[n.id].y) / 2}%` }} data-testid={`dg-edge-${n.id}`}>
                {EDGE_LABEL[n.edge]}{n.edge === "synced" ? " ✓" : ""}</span>))}
            <button type="button" className="dg-node center" style={{ left: `${CENTER.x}%`, top: `${CENTER.y}%` }}
              onClick={() => { setPick("workspace"); setMsg(null); }} aria-pressed={pick === "workspace"} aria-label={`Current workspace: ${ws.name ?? "My workspace"}`} data-testid="dg-center">
              <span className="dg-ic" aria-hidden="true">{ICON.center}</span>
              <span className="dg-t">Current workspace</span><span className="dg-s">{ws.name ?? "My workspace"}</span><span className="dg-s pos">● Active</span>
            </button>
            {g.nodes.map((n) => (
              <button key={n.id} type="button" className={`dg-node k-${n.kind} e-${n.edge}${n.enabled ? "" : " off"}${pick === n.id ? " picked" : ""}`}
                style={{ left: `${POS[n.id].x}%`, top: `${POS[n.id].y}%` }} aria-pressed={pick === n.id}
                aria-label={`${n.title}: ${n.sub}. ${EDGE_LABEL[n.edge]}.`} data-testid={`dg-node-${n.id}`}
                onClick={() => { setPick(n.id); setMsg(null); audit(`Opened ${n.title}`, n.id); }}>
                <span className="dg-ic" aria-hidden="true">{ICON[n.kind]}</span>
                <span className="dg-t">{n.title}</span><span className="dg-s">{n.sub}</span>
              </button>))}
          </div>
        </div>

        {pick === "workspace" && (
          <aside className="dg-panel" role="dialog" aria-modal="false" aria-labelledby="dg-p-h" data-testid="dg-panel">
            <div className="dg-p-head">
              <span className="dg-ic" aria-hidden="true">{ICON.center}</span>
              <div><h3 id="dg-p-h">Current workspace</h3><p className="small muted">{ws.name ?? "My workspace"} · <span className="pos">Active</span></p></div>
              <button type="button" className="btn ghost" aria-label="Close" onClick={close} data-testid="dg-close">×</button>
            </div>
            <dl className="dg-summary">
              <div><dt>Records</dt><dd>{records}</dd></div>
              <div><dt>Approximate size</dt><dd>{fmtBytes(bytes)}</dd></div>
              <div><dt>Last change</dt><dd>{ws.updatedAt ? sinceText(ws.updatedAt, now) : "—"}</dd></div>
            </dl>
            <h4 className="small muted">Data sources ({g.nodes.length})</h4>
            <ul className="dg-sources" data-testid="dg-sources-list">
              {g.nodes.map((n) => (
                <li key={n.id}><button type="button" className="btn ghost" onClick={() => setPick(n.id)}>
                  <span aria-hidden="true">{ICON[n.kind]}</span> {n.title}<span className={`dg-tag e-${n.edge}`}>{EDGE_LABEL[n.edge]}</span></button></li>))}
            </ul>
            <button type="button" className="btn" data-testid="dg-connect-source" onClick={() => goTo("cloud-h", "Sync and devices", "server")}>Connect a source</button>
            <ImportPackage ws={ws} />
            <KillTheData ws={ws} />
          </aside>
        )}
        {node && (
          <aside className="dg-panel" role="dialog" aria-modal="false" aria-labelledby="dg-p-h" data-testid="dg-panel">
            <div className="dg-p-head">
              <span className="dg-ic" aria-hidden="true">{ICON[node.kind]}</span>
              <div><h3 id="dg-p-h">{node.title}</h3><p className="small muted">{node.sub}</p></div>
              <button type="button" className="btn ghost" aria-label="Close" onClick={close} data-testid="dg-close">×</button>
            </div>
            <p className={`dg-state e-${node.edge}`} data-testid="dg-state"><i aria-hidden="true" />{EDGE_LABEL[node.edge]}</p>
            <p className="small">{node.note}</p>
            <Summary node={node} ws={ws} now={now} />
            <div className="dg-actions">
              {node.id === "device" && (<>
                <button type="button" className="btn" data-testid="dg-backup" onClick={() => goTo("backup-box", "the backup box", "device")}>Save an encrypted backup</button>
                <button type="button" className="btn" data-testid="dg-browse" onClick={() => goTo("storage-card", "what is stored", "device")}>See what is stored</button>
                <button type="button" className="btn danger" data-testid="dg-wipe-device" onClick={() => setWipe("device")}>Wipe this device only…</button>
              </>)}
              {node.id === "server" && (node.enabled ? (<>
                <button type="button" className="btn primary" data-testid="dg-sync" disabled={sync.busy || !online} onClick={() => void forceSync()}>{sync.busy ? "Syncing…" : node.edge === "conflict" ? "Resolve: sync and merge" : "Sync now"}</button>
                <button type="button" className="btn" data-testid="dg-switch" disabled={!online} onClick={() => setAsk("switch")}>Use this copy on this device</button>
                <button type="button" className="btn" data-testid="dg-disconnect" onClick={() => setAsk("disconnect")}>Disconnect</button>
                <button type="button" className="btn danger" data-testid="dg-wipe-server" disabled={!online} onClick={() => setWipe("server")}>Wipe the server copy only…</button>
              </>) : (
                <button type="button" className="btn primary" data-testid="dg-connect" onClick={() => goTo("cloud-h", "Sync and devices", "server")}>{key ? "Link this device" : "Set up your server"}</button>
              ))}
              {node.id === "other" && (
                <button type="button" className="btn" data-testid="dg-add-device" disabled={!key} onClick={() => goTo("cloud-h", "Add a device", "other")}>Add a device</button>)}
              {node.id === "backup" && (
                <button type="button" className="btn primary" data-testid="dg-backup" onClick={() => goTo("backup-box", "the backup box", "backup")}>{node.enabled ? "Save a new backup" : "Save your first backup"}</button>)}
              {node.id === "shared" && <p className="small muted" data-testid="dg-shared-note">Nothing to do here yet.</p>}
            </div>
            {undo && <button type="button" className="btn" data-testid="dg-undo" onClick={() => void doUndo()}>Undo the switch</button>}
            {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "pos small" : "error"} data-testid="dg-msg">{msg.text}</p>}
            <AuditList log={log.filter((e) => e.node === node.id || e.node === "all")} title={`Activity · ${node.title}`} />
          </aside>
        )}
      </div>

      <div className="dg-stats" data-testid="dg-stats">
        <div className={`dg-stat st-${g.status}`}><span className="small muted">Sync status</span><b>{g.statusLine}</b><span className="small muted">{sync.at ? sinceText(sync.at, now) : linked ? "Not yet" : "Not linked"}</span></div>
        <div className="dg-stat"><span className="small muted">Data sources</span><b data-testid="dg-sources">{g.stats.sources}</b><span className="small muted">{g.stats.pending} pending</span></div>
        <div className="dg-stat"><span className="small muted">Links</span><b>{g.stats.active}</b><span className="small muted">{g.stats.conflicts} conflict{g.stats.conflicts === 1 ? "" : "s"}</span></div>
        <div className="dg-stat"><span className="small muted">Data on this device</span><b data-testid="dg-bytes">{fmtBytes(bytes)}</b><span className="small muted">{records} records</span></div>
      </div>
      <ul className="dg-legend" aria-label="What the link colours mean">
        {(["synced", "pending", "conflict", "offline"] as EdgeState[]).map((e) => <li key={e} className={`e-${e}`}><i aria-hidden="true" />{e === "offline" ? "Offline or not connected" : EDGE_LABEL[e]}</li>)}
      </ul>
      {!pick && <div className="dg-kill"><ImportPackage ws={ws} /><KillTheData ws={ws} /></div>}
      {!pick && <AuditList log={log} title="Data activity" />}
      <WipeSource ws={ws} which={wipe} onClose={(m) => { setWipe(null); if (m) setMsg({ ok: true, text: m }); }} />

      <Modal open={ask === "switch"} onClose={() => setAsk(null)} title="Use the server copy on this device?">
        <p>This device will show the copy on your server{remote?.device ? `, last changed on your ${remote.device}` : ""}{remote?.at ? ` ${prettyDate(remote.at.slice(0, 10))} ${prettyTime(remote.at)}` : ""}.</p>
        <p className="small muted">This device's current data ({records} records) is kept on this device first, so you can undo.</p>
        <div className="controls">
          <button type="button" className="btn primary" data-testid="dg-switch-yes" onClick={() => void doSwitch()}>Use the server copy</button>
          <button type="button" className="btn" onClick={() => setAsk(null)}>Cancel</button>
        </div>
      </Modal>
      <Modal open={ask === "disconnect"} onClose={() => setAsk(null)} title="Disconnect from your server?">
        <p>This device stops syncing. Nothing is deleted: your server copy and this device's data both stay.</p>
        <div className="controls">
          <button type="button" className="btn primary" data-testid="dg-disconnect-yes" onClick={doDisconnect}>Disconnect</button>
          <button type="button" className="btn" onClick={() => setAsk(null)}>Cancel</button>
        </div>
      </Modal>
    </section>
  );
}

function Summary({ node, ws, now }: { node: DataNode; ws: Workspace; now: string }) {
  const rows: Array<[string, string]> = [];
  if (node.records !== null) rows.push(["Records", String(node.records)]);
  if (node.bytes !== null) rows.push(["Approximate size", fmtBytes(node.bytes)]);
  if (node.id === "device") rows.push(["Schema version", String(ws.schemaVersion)], ["Encrypted", "Yes, with your passphrase"]);
  if (node.id === "server" || node.id === "other" || node.id === "backup") rows.push([node.id === "backup" ? "Saved" : "Last sync", node.lastAt ? sinceText(node.lastAt, now) : "Never"]);
  if (node.id === "server" && node.enabled) rows.push(["Encrypted", "Yes, before it leaves the device"]);
  return (
    <dl className="dg-summary" data-testid="dg-summary">
      {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
    </dl>
  );
}

function AuditList({ log, title }: { log: AuditEntry[]; title: string }) {
  const [all, setAll] = useState(false);
  if (!log.length) return null;
  const shown = all ? log : log.slice(0, 5);
  return (
    <details className="dg-audit" data-testid="dg-audit">
      <summary>{title} ({log.length})</summary>
      <ol>
        {shown.map((e, k) => (
          <li key={`${e.at}-${k}`} className={e.ok ? "" : "bad"}><time dateTime={e.at}>{prettyDate(e.at.slice(0, 10))} {prettyTime(e.at)}</time> {e.action}{e.ok ? "" : " — failed"}{e.detail ? `: ${e.detail}` : ""}</li>))}
      </ol>
      {log.length > 5 && <button type="button" className="btn ghost" onClick={() => setAll((a) => !a)}>{all ? "Show fewer" : `Show all ${log.length}`}</button>}
    </details>
  );
}
