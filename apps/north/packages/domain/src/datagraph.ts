/**
 * Slice 153 (FEAT-DS-001, PBI 58): the data graph. Every place NORTH keeps the owner's data is a node
 * (this device, NORTH's server, other linked devices, the last backup, a shared workspace that is not
 * available yet) and every link between this workspace and a node is an edge with a state: synced,
 * pending, conflict, offline or off. Pure: the screen passes in what it knows and draws the result.
 */
export type DataNodeKind = "device" | "server" | "other" | "backup" | "shared";
export type EdgeState = "synced" | "pending" | "conflict" | "offline" | "off";

export interface DataNode {
  id: DataNodeKind;
  kind: DataNodeKind;
  title: string;
  sub: string;
  edge: EdgeState;
  /** False when the node is shown greyed out: not connected, not set up or not available. */
  enabled: boolean;
  lastAt: string | null;
  records: number | null;
  bytes: number | null;
  note: string;
}

export interface GraphInput {
  now: string;
  deviceName: string;
  records: number;
  bytes: number;
  /** This device holds the NORTH key and is linked to the server copy. */
  linked: boolean;
  hasKey: boolean;
  online: boolean;
  sync: { busy: boolean; at: string | null; error: string | null };
  /** What the server last said about its copy (from a pull), or null if not asked yet. */
  remote: { at: string | null; device: string | null } | null;
  lastBackup: string | null;
}

export interface DataGraph {
  nodes: DataNode[];
  stats: { sources: number; pending: number; active: number; conflicts: number; offline: number; bytes: number };
  status: "ok" | "pending" | "attention";
  statusLine: string;
}

const MIN = 60_000, DAY = 86_400_000;
const ago = (at: string | null, now: string): string => {
  if (!at) return "never";
  const d = Date.parse(now) - Date.parse(at);
  if (!Number.isFinite(d) || d < MIN) return "just now";
  if (d < 60 * MIN) return `${Math.floor(d / MIN)} min ago`;
  if (d < DAY) return `${Math.floor(d / (60 * MIN))} h ago`;
  const days = Math.floor(d / DAY);
  return `${days} day${days === 1 ? "" : "s"} ago`;
};
export const sinceText = ago;

export function serverEdge(i: GraphInput): EdgeState {
  if (!i.hasKey || !i.linked) return "off";
  if (!i.online) return "offline";
  if (i.sync.error === "conflict") return "conflict";
  if (i.sync.error) return "offline";
  if (i.sync.busy || !i.sync.at) return "pending";
  return "synced";
}

export function backupEdge(last: string | null, now: string): EdgeState {
  if (!last) return "off";
  return Date.parse(now) - Date.parse(last) <= 7 * DAY ? "synced" : "pending";
}

export function buildGraph(i: GraphInput): DataGraph {
  const srv = serverEdge(i);
  const other = i.remote?.device && i.remote.device !== i.deviceName ? i.remote.device : null;
  const nodes: DataNode[] = [
    { id: "device", kind: "device", title: "This device", sub: i.deviceName, edge: "synced", enabled: true, lastAt: i.now, records: i.records, bytes: i.bytes,
      note: "Your main copy, encrypted on this device. NORTH works from it offline." },
    { id: "server", kind: "server", title: "NORTH server", sub: srv === "off" ? (i.hasKey ? "Not linked" : "Not set up") : "Encrypted copy", edge: srv, enabled: srv !== "off",
      lastAt: i.sync.at, records: null, bytes: null,
      note: srv === "off" ? "Link this device in Sync and devices to keep an encrypted copy on your server." : srv === "offline" ? (i.online ? `Last try failed: ${i.sync.error}` : "This device is offline. The server copy is still there.") : "Keeps your devices in step. Only your devices can read it." },
    { id: "other", kind: "other", title: other ? "Other device" : "Other devices", sub: other ?? (srv === "off" ? "None linked" : "None seen yet"), edge: other && srv !== "off" ? (srv === "conflict" ? "conflict" : srv === "offline" ? "offline" : "synced") : "off",
      enabled: !!other && srv !== "off", lastAt: other ? i.remote?.at ?? null : null, records: null, bytes: null,
      note: other ? `Last change came from ${other}, ${ago(i.remote?.at ?? null, i.now)}. It syncs through your server.` : "Add a device with a one-time code in Sync and devices." },
    { id: "backup", kind: "backup", title: "Backup", sub: i.lastBackup ? `Saved ${ago(i.lastBackup, i.now)}` : "No backup yet", edge: backupEdge(i.lastBackup, i.now), enabled: !!i.lastBackup,
      lastAt: i.lastBackup, records: null, bytes: null,
      note: i.lastBackup ? "An encrypted file you saved. It is a recovery point; it does not update by itself." : "Save an encrypted backup file to have a recovery point." },
    { id: "shared", kind: "shared", title: "Shared workspace", sub: "Not available yet", edge: "off", enabled: false, lastAt: null, records: null, bytes: null,
      note: "Sharing with family or an advisor is not part of NORTH yet. It stays greyed out until it is." },
  ];
  const live = nodes.filter((n) => n.enabled);
  const stats = {
    sources: live.length,
    pending: live.filter((n) => n.edge === "pending").length,
    active: nodes.filter((n) => n.edge !== "off").length,
    conflicts: nodes.filter((n) => n.edge === "conflict").length,
    offline: nodes.filter((n) => n.edge === "offline").length,
    bytes: i.bytes,
  };
  const status = stats.conflicts || stats.offline ? "attention" : stats.pending ? "pending" : "ok";
  const statusLine = status === "attention" ? (stats.conflicts ? "A copy needs a decision" : "A copy can't be reached") : status === "pending" ? "Catching up" : "All copies up to date";
  return { nodes, stats, status, statusLine };
}

/** Audit log (FEAT-DS-001 §7): every switch, sync, export and wipe, newest first, at most 200. */
export interface AuditEntry { at: string; action: string; node: DataNodeKind | "all"; ok: boolean; detail?: string }
export const AUDIT_KEY = "north.data.audit";
export const AUDIT_MAX = 200;
export function addAudit(log: readonly AuditEntry[], e: AuditEntry): AuditEntry[] {
  return [{ ...e, detail: e.detail?.slice(0, 120) }, ...log].slice(0, AUDIT_MAX);
}
export function parseAudit(raw: string | null): AuditEntry[] {
  try {
    const v = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? v.filter((x) => x && typeof x.at === "string" && typeof x.action === "string").slice(0, AUDIT_MAX) : [];
  } catch { return []; }
}

export const EDGE_LABEL: Record<EdgeState, string> = { synced: "Synced", pending: "Pending", conflict: "Conflict", offline: "Offline", off: "Not connected" };
