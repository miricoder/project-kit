import { useEffect, useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import { useStore } from "../store.tsx";
import { cloudCall, cloudStatus, createKeys, disablePush, enablePush, pushSupported, type CloudStatus } from "../cloud.ts";
import { linkDevice, remoteCopy, syncOnce, useSyncState } from "../devicesync.ts";
import { prettyTime } from "../time.ts";

type Keys = Awaited<ReturnType<typeof createKeys>>;

function Copy({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" className="btn" aria-label={`Copy ${label}`} onClick={async () => {
    try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 2000); } catch { /* the value is selectable */ }
  }}>{done ? "Copied" : "Copy"}</button>;
}

const Check = ({ ok, children }: { ok: boolean; children: React.ReactNode }) => (
  <li className={ok ? "ok" : "todo"}><span aria-hidden="true">{ok ? "✓" : "○"}</span> {children}<span className="sr-only">{ok ? " (done)" : " (to do)"}</span></li>
);

/**
 * Workspace → Notifications & Claude (slice 33, ADR-0020): sets up NORTH's server on Vercel step by
 * step — keys made on this device, notifications that arrive with NORTH closed, and the Claude connector.
 */
export function CloudCard({ ws }: { ws: Workspace }) {
  const { dispatch } = useStore();
  const cloud = ws.cloud;
  const [st, setSt] = useState<CloudStatus | null | "loading">("loading");
  const [keys, setKeys] = useState<Keys | null>(null);
  const [match, setMatch] = useState<boolean | null>(null);
  const [entered, setEntered] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const setCloud = (c: Workspace["cloud"]) => dispatch({ type: "patch", patch: { cloud: c } });
  const refresh = async () => {
    const s = await cloudStatus();
    setSt(s);
    if (s?.keys && cloud?.key) setMatch((await cloudCall(cloud.key, "check", {})).ok); else setMatch(null);
  };
  useEffect(() => { void refresh(); }, [cloud?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const s = st === "loading" ? null : st;
  const signedIn = !!(s?.keys && cloud?.key && match);
  const origin = typeof location !== "undefined" ? location.origin : "";
  return (
    <section className="card cloud-card" aria-labelledby="cloud-h" data-testid="cloud-card">
      <div className="controls" style={{ justifyContent: "space-between" }}>
        <h2 id="cloud-h" style={{ margin: 0 }}>Notifications &amp; Claude</h2>
        <span className={`badge ${signedIn ? "st-ok" : "st-warning"}`} data-testid="cloud-state">{st === "loading" ? "Checking…" : signedIn ? "Ready" : "Setup"}</span>
      </div>
      <p className="small muted" style={{ margin: "6px 0" }}>NORTH's own server on Vercel sends window and plan alerts with NORTH closed, and lets Claude read your plans and send windows for you to approve. Plans only — never finances.</p>
      {st === "loading" ? <p className="small muted">Checking NORTH's server…</p> : !s ? (
        <p className="small error" role="alert">{typeof navigator !== "undefined" && navigator.onLine === false ? "You are offline. Setup continues when you are back online." : "NORTH's server could not be reached. Reload NORTH once it is online."}</p>
      ) : (<>
        <ol className="cloud-checks small" data-testid="cloud-checks">
          <Check ok={s.redis}>Upstash Redis connected in Vercel</Check>
          <Check ok={s.qstash}>Upstash QStash connected in Vercel</Check>
          <Check ok={s.keys}>NORTH keys added in Vercel</Check>
          <Check ok={signedIn}>This device signed in</Check>
        </ol>
        {(!s.redis || !s.qstash) && <p className="small">In Vercel: <strong>north → Storage</strong> (Redis) and <strong>vercel.com/marketplace/upstash → QStash</strong>, connect each to <strong>north</strong>, then Redeploy.</p>}

        {!s.keys && (<div className="cloud-step" data-testid="cloud-keys">
          {!keys ? (<>
            <p className="small"><strong>Make your keys.</strong> They are created on this device and never pass through anyone else.</p>
            <button type="button" className="btn primary" data-testid="cloud-create" onClick={async () => {
              const k = await createKeys(); setKeys(k); setCloud({ key: k.NORTH_CONNECTOR_PASSWORD, share: true });
            }}>Create keys</button>
          </>) : (<>
            <p className="small"><strong>Add these 3 to Vercel</strong>: north → Settings → Environment Variables. For each: paste the name as <em>Key</em>, the value as <em>Value</em>, tick Production and Preview, Save. Then Deployments → latest → ⋯ → <strong>Redeploy</strong>.</p>
            <dl className="cloud-keys">
              {(Object.keys(keys) as Array<keyof Keys>).map((name) => (
                <div key={name} className="key-row">
                  <dt><code>{name}</code> <Copy value={name} label={`${name} name`} /></dt>
                  <dd><code data-testid={`key-${name}`}>{keys[name]}</code> <Copy value={keys[name]} label={`${name} value`} /></dd>
                </div>))}
            </dl>
            <p className="small muted">Keep this screen open until all three are saved. If you leave it, tap Create keys again and use the new ones.</p>
          </>)}
          <button type="button" className="btn" onClick={() => void refresh()}>I redeployed — check again</button>
        </div>)}

        {s.keys && !signedIn && (<form className="cloud-step form-grid" onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setMsg(null);
          const r = await cloudCall(entered.trim(), "check", {});
          if (r.ok) { setCloud({ ...(cloud ?? {}), key: entered.trim(), share: cloud?.share ?? true }); setEntered(""); } else setMsg(r.data.error ?? "That key did not work.");
          setBusy(false);
        }}>
          <p className="small">{cloud?.key ? "The NORTH key on this device does not match Vercel. Paste the NORTH_CONNECTOR_PASSWORD value from Vercel:" : "Sign this device in with your NORTH_CONNECTOR_PASSWORD (from the device that made the keys, or Vercel):"}</p>
          <label className="field">NORTH key<input type="password" autoComplete="off" value={entered} onChange={(e) => setEntered(e.target.value)} data-testid="cloud-key" /></label>
          {msg && <p className="small error" role="alert">{msg}</p>}
          <button className="btn primary" type="submit" disabled={busy || entered.trim().length < 12}>Sign in</button>
        </form>)}

        {!signedIn && (
          <div className="cloud-step" data-testid="cloud-locked">
            <h3>Sync between your devices · Notifications from NORTH · Claude</h3>
            <p className="small">These switch on here as soon as the step{!s.keys ? "s" : ""} above {!s.keys ? "are" : "is"} done:</p>
            <ol className="small cloud-howto">
              {!s.keys && <><li>Tap <strong>Create keys</strong> above.</li><li>Add the 3 keys in Vercel and <strong>Redeploy</strong>.</li><li>Tap <strong>I redeployed — check again</strong>.</li></>}
              {s.keys && <li>Sign this device in with your NORTH key above.</li>}
            </ol>
          </div>)}
        {signedIn && cloud && (<>
          <SyncSection ws={ws} />
          <div className="cloud-step" data-testid="cloud-push">
            <h3>Notifications from NORTH</h3>
            {cloud.push ? (<>
              <p className="small"><span className="badge st-ok" data-testid="push-state">On</span> Alerts arrive at the times you chose, even with NORTH closed.</p>
              <div className="controls">
                <button type="button" className="btn" data-testid="push-test" onClick={async () => {
                  const r = await cloudCall<{ sent?: number }>(cloud.key, "push/test", {});
                  setMsg(r.ok && r.data.sent ? "Sent from the server. Lock your phone to see it arrive." : r.data.error ?? "Nothing was delivered. Turn notifications off and on again.");
                }}>Send a test from the server</button>
                <button type="button" className="btn ghost" onClick={async () => { await disablePush(cloud.key); setCloud({ ...cloud, push: false }); }}>Turn off</button>
              </div>
            </>) : (<>
              <p className="small">Get each window, plan and goal alert from NORTH's server, so it arrives with NORTH closed.{!pushSupported() ? " On iPhone this needs NORTH opened from its Home Screen icon." : ""}</p>
              <button type="button" className="btn primary" data-testid="push-on" disabled={busy || !s.qstash} onClick={async () => {
                setBusy(true); setMsg(null);
                const err = await enablePush(cloud.key, s.vapidPublicKey!);
                if (err) setMsg(err); else setCloud({ ...cloud, push: true });
                setBusy(false);
              }}>Get notifications from NORTH</button>
            </>)}
          </div>
          <div className="cloud-step" data-testid="cloud-claude">
            <h3>Claude</h3>
            <label className="check"><input type="checkbox" checked={cloud.share !== false} onChange={(e) => setCloud({ ...cloud, share: e.target.checked })} /> Share plans with Claude (must-haves, windows, scores, open plans)</label>
            <ol className="small cloud-howto">
              <li>On <strong>claude.ai</strong>: Settings → Connectors → <strong>Add custom connector</strong>. Name: <strong>NORTH</strong>. URL: <code data-testid="mcp-url">{origin}/mcp</code> <Copy value={`${origin}/mcp`} label="connector address" /></li>
              <li>Tap <strong>Connect</strong> and enter your NORTH password: <button type="button" className="btn ghost" onClick={() => setShowPw((v) => !v)}>{showPw ? "Hide" : "Show"}</button> {showPw && <><code>{cloud.key}</code> <Copy value={cloud.key} label="NORTH password" /></>}</li>
              <li>Customize → Skills → upload <a href="north-time-coach.zip" download data-testid="skill-link">north-time-coach.zip</a>.</li>
              <li>In the Claude app: “Using NORTH, plan my windows for tomorrow.” Then approve it in Plan → Windows.</li>
            </ol>
          </div>
          {msg && <p className="small" role="status">{msg}</p>}
        </>)}
      </>)}
    </section>
  );
}

/** Sync this device with the others (slice 34): link once, then it keeps itself in step. */
function SyncSection({ ws }: { ws: Workspace }) {
  const { dispatch } = useStore();
  const sync = useSyncState();
  const [copy, setCopy] = useState<Awaited<ReturnType<typeof remoteCopy>> | "loading">("loading");
  const [msg, setMsg] = useState<string | null>(null);
  const key = ws.cloud!.key, linked = !!ws.cloud!.syncId;
  const apply = (next: Workspace) => dispatch({ type: "remote", ws: next });
  useEffect(() => { if (!linked) void remoteCopy(key).then(setCopy); }, [key, linked]);
  const link = async (choice: "replace" | "merge" | "upload") => { setMsg(null); const err = await linkDevice(ws, choice, apply); if (err) setMsg(err); };
  return (
    <div className="cloud-step" data-testid="cloud-sync">
      <h3>Sync between your devices</h3>
      {linked ? (<>
        <p className="small"><span className={`badge ${sync.error ? "st-warning" : "st-ok"}`} data-testid="sync-state">{sync.busy ? "Syncing…" : sync.error ? "Needs attention" : "On"}</span>{" "}
          {sync.at ? `Last synced ${prettyTime(sync.at)}${sync.from ? ` · from ${sync.from}` : ""}.` : "Syncing this device…"} Everything is encrypted on the device before it leaves.</p>
        {sync.error && <p className="small error" role="alert">{sync.error}</p>}
        <button type="button" className="btn" data-testid="sync-now" disabled={sync.busy} onClick={() => void syncOnce(() => ws, apply)}>Sync now</button>
      </>) : copy === "loading" ? <p className="small muted">Checking for a synced copy…</p> : !copy ? (
        <p className="small error">NORTH's server could not be reached.</p>
      ) : copy.exists ? (<>
        <p className="small">A synced copy exists{copy.device ? ` from your ${copy.device}` : ""}{copy.at ? `, last updated ${prettyTime(copy.at)}` : ""}. Choose how this device joins:</p>
        <button type="button" className="btn primary" data-testid="sync-replace" onClick={() => void link("replace")}>Use the synced copy (replace this device's data)</button>
        <button type="button" className="btn" data-testid="sync-merge" onClick={() => void link("merge")}>Merge this device's data into it</button>
        <p className="small muted">Pick “Use the synced copy” on a new device, such as your laptop after setting up your phone.</p>
      </>) : (<>
        <p className="small">Start syncing from this device. Then sign your other devices in here and choose “Use the synced copy”.</p>
        <button type="button" className="btn primary" data-testid="sync-upload" onClick={() => void link("upload")}>Start syncing from this device</button>
      </>)}
      {msg && <p className="small error" role="alert">{msg}</p>}
    </div>
  );
}
