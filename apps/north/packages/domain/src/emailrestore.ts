/**
 * Slice 85: restore windows from a file I emailed myself (design Em2A). Reads the unlocked file, shows
 * what it would add before anything changes, then adds what is missing (the default, never changes a
 * window or plan already here) or puts the emailed version back. Only windows and plans are touched:
 * Compass, Forecast and settings never change.
 */
import type { PlanItem } from "./plan.ts";
import type { TimeWindow } from "./windows.ts";
import { dayLabel } from "./emailwindows.ts";

export interface WindowsFile { from: string; to: string; currency: string; windows: TimeWindow[]; planItems: PlanItem[] }
export type WindowsFileRead = { ok: true; file: WindowsFile } | { ok: false; reason: string };

const obj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const str = (x: unknown): x is string => typeof x === "string" && x.length > 0;

/** Checks an unlocked file is an emailed windows file, with windows and plans NORTH can use. */
export function readWindowsFile(data: unknown): WindowsFileRead {
  if (!obj(data)) return { ok: false, reason: "This file is not an emailed NORTH windows file." };
  if (data.kind !== "north-windows")
    return { ok: false, reason: Array.isArray(data.accounts) || Array.isArray(data.transactions) ? "This is a full NORTH backup. Use Restore from a .north file below." : "This file is not an emailed NORTH windows file." };
  if (data.schemaVersion !== 1) return { ok: false, reason: "This file was made by a newer NORTH. Update NORTH, then try again." };
  const windows = data.windows, plans = data.planItems ?? [];
  if (!Array.isArray(windows) || !windows.every((w) => obj(w) && str(w.id) && str(w.start) && str(w.end) && typeof w.title === "string"))
    return { ok: false, reason: "The windows in this file cannot be read." };
  if (!Array.isArray(plans) || !plans.every((p) => obj(p) && str(p.id) && typeof p.text === "string"))
    return { ok: false, reason: "The plans in this file cannot be read." };
  const range = obj(data.range) ? data.range : {};
  return { ok: true, file: {
    from: String(range.from ?? ""), to: String(range.to ?? ""), currency: String(data.currency ?? "USD"),
    windows: (windows as TimeWindow[]).map((w) => ({ ...w, itemIds: Array.isArray(w.itemIds) ? w.itemIds : [], criteria: w.criteria ?? [], alerts: w.alerts ?? [] })),
    planItems: plans as PlanItem[],
  } };
}

/** One line for a file that cannot be opened (the lock cannot tell a wrong password from a changed file). */
export function windowsFileReason(archiveReason: string): string {
  if (/newer/i.test(archiveReason)) return "This file was made by a newer NORTH. Update NORTH, then try again.";
  if (/Wrong passphrase|tampered/i.test(archiveReason)) return "Wrong password, or the file was changed after it was sent.";
  if (/too large/i.test(archiveReason)) return "This file is too large to be an emailed windows file.";
  if (/manifest|schema|malformed/i.test(archiveReason)) return "The file was changed after it was sent.";
  return "This file is not an emailed NORTH windows file.";
}

export interface RestoreRow { id: string; label: string; here: boolean }
export interface RestorePreview { windowsToAdd: number; plansToAdd: number; windowsHere: number; plansHere: number; rows: RestoreRow[]; nothingNew: boolean }

const dayOf = (w: TimeWindow) => w.date ?? w.start.slice(0, 10);
const byTime = (a: TimeWindow, b: TimeWindow) => dayOf(a).localeCompare(dayOf(b)) || a.start.localeCompare(b.start);

/** What restoring would do, before anything changes. Windows to add come first in the list. */
export function previewWindowsFile(ws: { windows?: readonly TimeWindow[]; planItems?: readonly PlanItem[] }, f: WindowsFile): RestorePreview {
  const haveW = new Set((ws.windows ?? []).map((w) => w.id)), haveP = new Set((ws.planItems ?? []).map((p) => p.id));
  const sorted = [...f.windows].sort(byTime);
  const rows = sorted.map((w) => ({ id: w.id, label: `${dayLabel(dayOf(w))} · ${w.title || "Window"}`, here: haveW.has(w.id) }))
    .sort((a, b) => Number(a.here) - Number(b.here));
  const windowsToAdd = rows.filter((r) => !r.here).length, plansToAdd = f.planItems.filter((p) => !haveP.has(p.id)).length;
  return { windowsToAdd, plansToAdd, windowsHere: rows.length - windowsToAdd, plansHere: f.planItems.length - plansToAdd, rows, nothingNew: windowsToAdd + plansToAdd === 0 };
}

/**
 * The windows and plans after a restore. "add" keeps everything already here as it is and adds what is
 * missing (a plan added to a window already here joins it). "replace" also puts the emailed version back
 * over the same windows and plans. Nothing outside the file changes, and ids stay as they were sent, so
 * the same file twice adds nothing.
 */
export function applyWindowsFile(ws: { windows?: readonly TimeWindow[]; planItems?: readonly PlanItem[] }, f: WindowsFile, mode: "add" | "replace"): { windows: TimeWindow[]; planItems: PlanItem[] } {
  const fileW = new Map(f.windows.map((w) => [w.id, w])), fileP = new Map(f.planItems.map((p) => [p.id, p]));
  const haveP = new Set((ws.planItems ?? []).map((p) => p.id));
  const newPlans = f.planItems.filter((p) => !haveP.has(p.id)).map((p) => structuredClone(p));
  const planItems = [
    ...(ws.planItems ?? []).map((p) => (mode === "replace" && fileP.has(p.id) ? structuredClone(fileP.get(p.id)!) : p)),
    ...newPlans,
  ];
  const joined = (w: TimeWindow, from: TimeWindow) => {
    const add = newPlans.filter((p) => p.windowId === w.id || from.itemIds.includes(p.id)).map((p) => p.id).filter((id) => !w.itemIds.includes(id));
    return add.length ? { ...w, itemIds: [...w.itemIds, ...add] } : w;
  };
  const haveW = new Set((ws.windows ?? []).map((w) => w.id));
  const windows = [
    ...(ws.windows ?? []).map((w) => {
      const from = fileW.get(w.id);
      if (!from) return w;
      return mode === "replace" ? structuredClone(from) : joined(w, from);
    }),
    ...f.windows.filter((w) => !haveW.has(w.id)).map((w) => structuredClone(w)),
  ];
  return { windows, planItems };
}

/** "Back: 2 windows, 8 plans." */
export function restoredLine(p: Pick<RestorePreview, "windowsToAdd" | "plansToAdd">, mode: "add" | "replace", replaced = 0): string {
  const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;
  if (mode === "replace") return `Back as emailed: ${n(replaced, "window")} put back, ${n(p.windowsToAdd, "window")} and ${n(p.plansToAdd, "plan")} added.`;
  return `Back: ${n(p.windowsToAdd, "window")}, ${n(p.plansToAdd, "plan")}.`;
}
