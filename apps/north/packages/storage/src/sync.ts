/**
 * Client side of sync (spec §06): ops leave the outbox only after the server durably
 * acknowledges them. Conflicts are parked for an explicit owner choice, never auto-resolved
 * for financial data.
 */
export interface QueuedOp {
  opId: string; entityType: string; entityId: string; baseVersion: number; op: "put" | "delete";
  deviceId: string; epoch: number; data?: Record<string, unknown>;
}
export type OpResult =
  | { opId: string; status: "applied" | "duplicate"; version: number }
  | { opId: string; status: "conflict"; server: { version: number; data: Record<string, unknown> | null } }
  | { opId: string; status: "rejected"; code: string };
export interface PushResponse { results: OpResult[]; epoch: number }
export interface SyncTransport { push(body: { deviceId: string; epoch: number; ops: QueuedOp[] }): Promise<PushResponse> }

export interface Outbox {
  pending(): QueuedOp[];
  ack(opIds: string[]): void;
  park(op: QueuedOp, server: { version: number; data: Record<string, unknown> | null }): void;
}

export class MemoryOutbox implements Outbox {
  private queue: QueuedOp[];
  private parked: Array<{ op: QueuedOp; server: { version: number; data: Record<string, unknown> | null } }> = [];
  constructor(ops: QueuedOp[] = []) { this.queue = [...ops]; }
  pending() { return [...this.queue]; }
  ack(ids: string[]) { this.queue = this.queue.filter((o) => !ids.includes(o.opId)); }
  park(op: QueuedOp, server: { version: number; data: Record<string, unknown> | null }) { this.ack([op.opId]); this.parked.push({ op, server }); }
  conflicts() { return this.parked.map((p) => ({ opId: p.op.opId, mine: p.op.data, theirs: p.server.data, serverVersion: p.server.version })); }
  /** Owner's explicit choice. "mine" re-queues against the current server version; "theirs" drops the local edit. */
  resolve(opId: string, choice: "mine" | "theirs"): QueuedOp {
    const i = this.parked.findIndex((p) => p.op.opId === opId);
    if (i < 0) throw new Error("no such conflict");
    const { op, server } = this.parked.splice(i, 1)[0]!;
    const next = { ...op, opId: crypto.randomUUID(), baseVersion: server.version };
    if (choice === "mine") this.queue.push(next);
    return next;
  }
}

/** One bounded push. Throws on transport failure, leaving every op queued for retry. */
export async function pushOnce(box: Outbox, t: SyncTransport, ctx: { deviceId: string; epoch: number; batch?: number }): Promise<PushResponse> {
  const ops = box.pending().slice(0, ctx.batch ?? 100);
  if (!ops.length) return { results: [], epoch: ctx.epoch };
  const res = await t.push({ deviceId: ctx.deviceId, epoch: ctx.epoch, ops });
  const done: string[] = [];
  for (const r of res.results) {
    if (r.status === "applied" || r.status === "duplicate") done.push(r.opId);
    else if (r.status === "conflict") { const op = ops.find((o) => o.opId === r.opId); if (op) box.park(op, r.server); }
  }
  box.ack(done);
  return res;
}

/** Exponential backoff with full jitter, capped. */
export const backoffMs = (attempt: number, base = 1000, cap = 5 * 60_000): number => Math.floor(Math.random() * Math.min(cap, base * 2 ** attempt));
