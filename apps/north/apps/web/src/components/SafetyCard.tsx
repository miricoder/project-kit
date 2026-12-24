import { useEffect, useState } from "react";
import type { SnapshotInfo } from "@north/storage";
import { useStore, type SafetyCopy } from "../store.tsx";
import { prettyDate, prettyTime } from "../time.ts";
import { Modal } from "./ui.tsx";
import { ClassicSwitch } from "./Shell1.tsx";

/**
 * Slice 104: Release 1 safety net. On the first unlock with Release 1, this device keeps an exact encrypted copy
 * of its data. This card shows it and restores it (today's data is copied first, so a restore can be undone).
 */
export function SafetyCard() {
  const { safety, ws } = useStore();
  const [info, setInfo] = useState<{ before: SnapshotInfo | null; undo: SnapshotInfo | null } | null>(null);
  const [ask, setAsk] = useState<SafetyCopy | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const refresh = () => { void safety.info().then(setInfo); };
  useEffect(refresh, [safety, ws?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const when = (s: SnapshotInfo) => `${prettyDate(s.at.slice(0, 10))} ${prettyTime(s.at)}`;
  const run = async (label: SafetyCopy) => {
    const err = await safety.restore(label);
    setAsk(null);
    setMsg(err ?? (label === "before-r1" ? "Restored the copy from before Release 1. Undo is below." : "Undone: your data is back as it was before the restore."));
    refresh();
  };
  return (
    <section className="card" aria-labelledby="safe-h" data-testid="safety-card">
      <h2 id="safe-h">Release 1 safety net</h2>
      {info?.before
        ? <p className="small" data-testid="safety-before">A copy of this device's data from <b>{when(info.before)}</b>, before Release 1: {info.before.records} records, encrypted, kept on this device.</p>
        : <p className="small muted" data-testid="safety-before">No copy yet. NORTH keeps one the next time you unlock with data on this device.</p>}
      <div className="controls">
        {info?.before && <button type="button" className="btn" data-testid="safety-restore" onClick={() => setAsk("before-r1")}>Restore that copy</button>}
        {info?.undo && <button type="button" className="btn" data-testid="safety-undo" onClick={() => setAsk("before-restore")}>Undo the last restore ({when(info.undo)})</button>}
      </div>
      {msg && <p role="status" className="small" data-testid="safety-msg">{msg}</p>}
      <ClassicSwitch />
      <Modal open={!!ask} onClose={() => setAsk(null)} title={ask === "before-r1" ? "Restore the copy from before Release 1?" : "Undo the last restore?"}>
        <p>{ask === "before-r1"
          ? "Your data goes back to how it was on this device before Release 1. Anything added since is set aside, not lost: NORTH copies today's data first, so you can undo this."
          : "Your data goes back to how it was just before the last restore."}</p>
        <div className="controls">
          <button type="button" className="btn primary" data-testid="safety-confirm" onClick={() => void run(ask!)}>{ask === "before-r1" ? "Restore" : "Undo restore"}</button>
          <button type="button" className="btn" onClick={() => setAsk(null)}>Cancel</button>
        </div>
      </Modal>
    </section>
  );
}
