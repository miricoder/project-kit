import type { Workspace as WS } from "@north/test-fixtures";
import { useStore } from "../store.tsx";
import { CloudCard } from "../components/Cloud.tsx";
import { EmailCard } from "../components/EmailWindows.tsx";
import { EmailSchedules } from "../components/EmailFollowUp.tsx";
import { RestoreWindows } from "../components/EmailRestore.tsx";
import { NotificationsCard } from "../components/Alerts.tsx";
import { AssistantCard } from "../assistant/Assistant.tsx";
import { ConflictsCard, ServerCard } from "../components/server.tsx";
import { BackupRestore, RenameWorkspace, WipeLocal } from "./Money.tsx";
import { scrollToWhenReady } from "../scrollTo.ts";
import { StorageCard } from "../components/MyData.tsx";
import { DataGraph } from "../components/DataGraph.tsx";

/**
 * Settings (slice 90, bug 3): everything the rest of NORTH uses, in one place — email, scheduled
 * emails, sync and devices, keys and connections, notifications, the on-phone assistant, data and
 * privacy, appearance. Workspace keeps only the records. Each section's heading id is what setup
 * links elsewhere in the app scroll to.
 */
export const SETTINGS_SECTIONS: Array<{ id: string; label: string }> = [
  { id: "data-h", label: "Data storage" },
  { id: "email-h", label: "Email" },
  { id: "email-sched-h", label: "Scheduled emails" },
  { id: "cloud-h", label: "Sync and devices" },
  { id: "keys-h", label: "Keys" },
  { id: "notify-h", label: "Notifications" },
  { id: "pa-h", label: "Assistant" },
  { id: "priv-h", label: "Data and privacy" },
  { id: "look-h", label: "Appearance" },
];

export function Settings({ ws, go, theme, toggleTheme }: {
  ws: WS; go: (r: "settings") => void; theme: "dark" | "light"; toggleTheme: () => void;
}) {
  const { serverAvailable, server } = useStore();
  return (
    <div className="grid" data-testid="view-settings">
      <nav className="settings-jump" aria-label="Settings sections">
        {SETTINGS_SECTIONS.map((s) => (
          <button key={s.id} type="button" className="chip" onClick={() => scrollToWhenReady(s.id)}>{s.label}</button>))}
      </nav>
      <DataGraph ws={ws} />
      <div className="grid g2">
        <EmailCard ws={ws} />
        <EmailSchedules ws={ws} go={go} />
        <CloudCard ws={ws} />
        <KeysCard ws={ws} />
        <NotificationsCard />
        <AssistantCard />
        <section className="card" aria-labelledby="priv-h" data-testid="privacy-card"><h2 id="priv-h">Data &amp; privacy</h2>
          <p className="muted">Everything is encrypted on this device.</p>
          <StorageCard ws={ws} />
          <div className="controls" data-testid="rename-row"><span className="small muted">Workspace name: <strong>{ws.name ?? "My workspace"}</strong></span><RenameWorkspace ws={ws} /></div>
          <RestoreWindows ws={ws} />
          <BackupRestore ws={ws} />
          <WipeLocal ws={ws} />
        </section>
        <section className="card" aria-labelledby="look-h" data-testid="appearance-card"><h2 id="look-h">Appearance and about</h2>
          <div className="controls" style={{ justifyContent: "space-between" }}>
            <span>Theme: <strong>{theme === "dark" ? "Dark" : "Light"}</strong></span>
            <button type="button" className="btn" onClick={toggleTheme}>{theme === "dark" ? "Use light theme" : "Use dark theme"}</button>
          </div>
          <p className="small muted" data-testid="build-id">NORTH version {__NORTH_BUILD__}</p>
        </section>
      </div>
      <ConflictsCard />
      {(serverAvailable || server.link) && <ServerCard />}
    </div>
  );
}

/**
 * Keys and connections: the NORTH key is entered once (Sync and devices) and every feature that talks
 * to NORTH's server uses that same key from this device's locked vault. This card shows what uses it.
 * It never shows the key itself.
 */
function KeysCard({ ws }: { ws: WS }) {
  const { server } = useStore();
  const has = !!ws.cloud?.key;
  const rows: Array<{ name: string; uses: string; ok: boolean; to: string }> = [
    { name: "NORTH key", uses: has ? "On this device, kept in your locked vault" : "Not set up on this device yet", ok: has, to: "cloud-h" },
    { name: "Email", uses: has ? "Uses the NORTH key" : "Needs the NORTH key", ok: has, to: "email-h" },
    { name: "Scheduled emails", uses: has ? "Uses the NORTH key" : "Needs the NORTH key", ok: has, to: "email-sched-h" },
    { name: "Phone alerts and Claude", uses: has ? "Uses the NORTH key" : "Needs the NORTH key", ok: has, to: "cloud-h" },
    ...(server.link ? [{ name: "Private server", uses: server.link.linked ? "Linked with its own device token" : "Not linked", ok: !!server.link.linked, to: "srv-h" }] : []),
  ];
  return (
    <section className="card" aria-labelledby="keys-h" data-testid="keys-card">
      <h2 id="keys-h">Keys and connections</h2>
      <p className="small muted">Enter a key once here; every part of NORTH that needs it uses the same one.</p>
      <ul className="list keys-list">
        {rows.map((r) => (
          <li key={r.name}>
            <span className={`chip ${r.ok ? "ok" : "warn"}`}><span className="dot" />{r.ok ? "Ready" : "Set up"}</span>
            <span className="grow"><strong>{r.name}</strong><br /><span className="small muted">{r.uses}</span></span>
            <button type="button" className="btn ghost" onClick={() => scrollToWhenReady(r.to)} aria-label={`Open ${r.name} settings`}>Open</button>
          </li>))}
      </ul>
    </section>
  );
}
