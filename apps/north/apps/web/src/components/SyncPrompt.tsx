import { useEffect, useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import { useStore } from "../store.tsx";
import { cloudStatus, type CloudStatus } from "../cloud.ts";
import { linkDevice, remoteCopy, syncOnce, useSyncState } from "../devicesync.ts";
import { usePairStatus } from "../pairing.ts";
import { isEmptyWorkspace } from "../scrollTo.ts";
import { prettyTime } from "../time.ts";
import { Icon, Modal } from "./ui.tsx";
import { AddDevice, JoinWithCode } from "./Cloud.tsx";

/**
 * Sync without hunting through Workspace (slice 36): after the passphrase NORTH asks once whether
 * to sync this device; a banner on every screen says when another device has data this one lacks or
 * changes have not gone out; the status chip opens Sync now and Add a device.
 */
type Situation =
  | { kind: "none" }                                   // server not set up, or nothing to do
  | { kind: "join" }                                   // keys exist on the server, this device has none
  | { kind: "link"; remote: { at: string | null; device: string | null } | null } // signed in, not syncing
  | { kind: "linked" };

const DISMISS = "north.syncprompt.dismissed";
const dismissed = () => { try { return sessionStorage.getItem(DISMISS) === "1"; } catch { return false; } };

function useSituation(ws: Workspace): { sit: Situation; st: CloudStatus | null } {
  const [sit, setSit] = useState<Situation>({ kind: "none" });
  const [st, setSt] = useState<CloudStatus | null>(null);
  const key = ws.cloud?.key, linked = !!ws.cloud?.syncId;
  const [tick, setTick] = useState(0);
  useEffect(() => { const f = () => setTick((t) => t + 1); addEventListener("north:cloud-ready", f); return () => removeEventListener("north:cloud-ready", f); }, []);
  useEffect(() => {
    let live = true;
    void (async () => {
      if (linked) { setSit({ kind: "linked" }); return; }
      const s = await cloudStatus();
      if (!live) return;
      setSt(s);
      if (!s?.keys) { setSit({ kind: "none" }); return; }
      if (!key) { setSit({ kind: "join" }); return; }
      const copy = await remoteCopy(key);
      if (live) setSit({ kind: "link", remote: copy?.exists ? { at: copy.at, device: copy.device } : null });
    })();
    return () => { live = false; };
  }, [key, linked, tick]);
  return { sit, st };
}

function oneClick(ws: Workspace, remote: { at: string | null; device: string | null } | null) {
  if (!remote) return { choice: "upload" as const, label: "Turn on sync", help: "Your other devices will get this device's data." };
  if (ws.demo || isEmptyWorkspace(ws)) return { choice: "replace" as const, label: "Sync this device", help: `Your ${remote.device ?? "other device"}'s data comes to this device.` };
  return { choice: "merge" as const, label: "Sync this device", help: `This device's data and your ${remote.device ?? "other device"}'s are combined; nothing is lost.` };
}

/** The banner and the one-time sheet after the passphrase. */
export function SyncBanner({ ws }: { ws: Workspace }) {
  const { dispatch } = useStore();
  const { sit } = useSituation(ws);
  const sync = useSyncState();
  const pair = usePairStatus();
  const [hide, setHide] = useState(dismissed);
  const [sheet, setSheet] = useState(false);
  const [step2, setStep2] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const apply = (next: Workspace) => dispatch({ type: "remote", ws: next });
  const actionable = sit.kind === "join" || sit.kind === "link";
  useEffect(() => { if (actionable && !hide && pair.state === "idle") setSheet(true); }, [actionable, sit.kind]); // eslint-disable-line react-hooks/exhaustive-deps
  const later = () => { try { sessionStorage.setItem(DISMISS, "1"); } catch { /* fine */ } setHide(true); setSheet(false); setStep2(false); };

  // Step 2 stays open after this device starts syncing: add the laptop right away.
  const addSheet = step2 && ws.cloud?.key ? (
    <Modal open={sheet} onClose={later} title="Step 2 of 2 · Add your other device">
      <div className="grid" style={{ gap: 10 }} data-testid="sync-step2">
        <p className="small"><strong>Sync is on.</strong> Now send this link to your laptop (or other phone) and open it there.</p>
        <AddDevice cloudKey={ws.cloud.key} autoStart onDone={later} />
        <button type="button" className="btn ghost" onClick={later}>Later</button>
      </div>
    </Modal>) : null;

  if (sit.kind === "linked") {
    if (addSheet) return addSheet;
    if (!sync.error) return null;
    return (
      <div className="card callout warn sync-banner" role="alert" data-testid="sync-banner">
        <span><strong>Not synced yet.</strong> {sync.error}</span>
        <button type="button" className="btn primary" disabled={sync.busy} onClick={() => void syncOnce(() => ws, apply)}>Sync now</button>
      </div>);
  }
  if (!actionable || pair.state === "joining" || pair.state === "done") return null;
  const one = sit.kind === "link" ? oneClick(ws, sit.remote) : null;
  const doSync = async () => {
    if (!one) return; setErr(null);
    const e = await linkDevice(ws, one.choice, apply);
    if (e) { setErr(e); return; }
    if (one.choice === "upload") { setStep2(true); setSheet(true); } else setSheet(false);
  };
  const body = sit.kind === "join" ? (
    <>
      <p className="small">Get your data from your phone and keep both in step.</p>
      <JoinWithCode ws={ws} />
    </>
  ) : (
    <>
      {one!.choice === "upload" && <p className="small muted">Step 1 of 2</p>}
      <p>{sit.remote ? <>Your <strong>{sit.remote.device ?? "other device"}</strong> has data{sit.remote.at ? ` (updated ${prettyTime(sit.remote.at)})` : ""} that this device does not.</> : "This device's data is not synced to your other devices yet."}</p>
      <p className="small muted">{one!.help} Encrypted on this device before it leaves.</p>
      {err && <p className="small error" role="alert">{err}</p>}
      <button type="button" className="btn primary" data-testid="sync-one-click" onClick={() => void doSync()}>{one!.label}</button>
    </>
  );
  return (<>
    {!hide && (
      <div className="card callout sync-banner" data-testid="sync-banner">
        <span>{sit.kind === "join" ? <><strong>Sync this device</strong> with your phone to see the same data.</> : sit.remote ? <><strong>Your {sit.remote.device ?? "other device"} has data this device does not.</strong></> : <><strong>Sync is off</strong> on this device.</>}</span>
        <span className="controls">
          {one ? <button type="button" className="btn primary" data-testid="sync-banner-go" onClick={() => void doSync()}>{one.label}</button>
            : <button type="button" className="btn primary" onClick={() => setSheet(true)}>Sync this device</button>}
          <button type="button" className="btn ghost" onClick={later}>Not now</button>
        </span>
        {err && <span className="small error" role="alert">{err}</span>}
      </div>)}
    {addSheet ?? (
      <Modal open={sheet} onClose={later} title="Sync this device">
        <div className="grid" style={{ gap: 10 }} data-testid="sync-sheet">
          {body}
          <button type="button" className="btn ghost" onClick={later}>Not now</button>
        </div>
      </Modal>)}
  </>);
}

/** One sheet for everything about devices: sync state, Sync now, Add a device, or join with a code. */
function DevicesSheet({ ws, open, onClose }: { ws: Workspace; open: boolean; onClose: () => void }) {
  const { dispatch } = useStore();
  const sync = useSyncState();
  const [err, setErr] = useState<string | null>(null);
  const [justOn, setJustOn] = useState(false);
  const linked = !!(ws.cloud?.key && ws.cloud.syncId);
  const apply = (n: Workspace) => dispatch({ type: "remote", ws: n });
  return (
    <Modal open={open} onClose={() => { setJustOn(false); onClose(); }} title="Devices">
      <div className="grid" style={{ gap: 10 }} data-testid="sync-chip-sheet">
        {linked ? (<>
          <AddDevice cloudKey={ws.cloud!.key} autoStart={justOn} />
          <p className="small">{sync.at ? `Last synced ${prettyTime(sync.at)}${sync.from ? ` · from ${sync.from}` : ""}.` : "Sync is on."} NORTH syncs by itself when it opens, every 30 seconds and after each change.</p>
          {sync.error && <p className="small error">{sync.error}</p>}
          <button type="button" className="btn" data-testid="chip-sync-now" disabled={sync.busy} onClick={() => void syncOnce(() => ws, apply)}>{sync.busy ? "Syncing…" : "Sync now"}</button>
        </>) : ws.cloud?.key ? (<>
          <p className="small">This device is not syncing yet. Turn it on, then add your other device.</p>
          {err && <p className="small error" role="alert">{err}</p>}
          <button type="button" className="btn primary" data-testid="devices-turn-on" onClick={async () => {
            setErr(null);
            const copy = await remoteCopy(ws.cloud!.key);
            const one = oneClick(ws, copy?.exists ? { at: copy.at, device: copy.device } : null);
            const e = await linkDevice(ws, one.choice, apply);
            if (e) setErr(e); else if (one.choice === "upload") setJustOn(true); else onClose();
          }}>Turn on sync</button>
        </>) : (<>
          <p className="small">Add this device with a link or code from your phone.</p>
          <JoinWithCode ws={ws} />
          <a className="btn ghost" href="#/workspace" onClick={onClose}>First device? Set up in Workspace</a>
        </>)}
      </div>
    </Modal>
  );
}

/** Always-visible top-bar button: opens Devices in one tap. */
export function DevicesButton({ ws }: { ws: Workspace }) {
  const sync = useSyncState();
  const [open, setOpen] = useState(false);
  const linked = !!(ws.cloud?.key && ws.cloud.syncId);
  const bad = !linked || !!sync.error;
  return (<>
    <button type="button" className="btn devices-btn" data-testid="devices-btn" aria-label={`Devices: ${linked ? (sync.error ? "not synced" : "sync on") : "sync off"}`} onClick={() => setOpen(true)}>
      <Icon.devices /><span>Devices</span><span className={`dot ${bad ? "warn" : "ok"}`} aria-hidden="true" />
    </button>
    <DevicesSheet ws={ws} open={open} onClose={() => setOpen(false)} />
  </>);
}

/** The status chip: shows sync state and opens the same Devices sheet. */
export function SyncChip({ ws, queued = 0 }: { ws: Workspace; queued?: number }) {
  const sync = useSyncState();
  const [open, setOpen] = useState(false);
  const linked = !!(ws.cloud?.key && ws.cloud.syncId);
  const label = !linked ? `Local only · sync off${queued > 0 ? ` · ${queued} change${queued === 1 ? "" : "s"} queued` : ""} · tap to set up` : sync.busy ? "Syncing…" : sync.error ? "Not synced · tap" : sync.at ? `Synced ${prettyTime(sync.at)}` : "Sync on";
  return (<>
    <button type="button" className={`chip chip-btn ${linked && !sync.error ? "ok" : "warn"}`} data-testid="sync-chip" onClick={() => setOpen(true)}><span className="dot" />{label}</button>
    <DevicesSheet ws={ws} open={open} onClose={() => setOpen(false)} />
  </>);
}
