import { useEffect, useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import { localStamp, rollOver, autoPlace, refreshLabels, defaultRoutine, spawnRepeats, settleOffers, fmtMin } from "@north/domain";
import { WindowsView } from "./Windows.tsx";
import { Timeline } from "./Timeline.tsx";
import { useStore } from "../store.tsx";
import { clearOpen, readOpen, type OpenTarget } from "../route.ts";
import { PresenceEditor, TripsEditor } from "../components/editors.tsx";
import { SchengenCard } from "../components/SchengenCard.tsx";
import { allPresence } from "../derive.ts";
import { windowPresence } from "@north/domain";
import { scrollToWhenReady } from "../scrollTo.ts";

/**
 * The plan clock (slices 39–40), on in both Plan tabs: every 20 s a plan unfinished at its planned finish rolls
 * on, and today's plans with no window go into the next window or free slot once it starts. One update, so the
 * two never overwrite each other.
 */
function usePlanClock(ws: Workspace): { text: string; at: number } | null {
  const { dispatch } = useStore();
  const [tick, setTick] = useState(0);
  const [notice, setNotice] = useState<{ text: string; at: number } | null>(null);
  useEffect(() => { const t = setInterval(() => setTick((x) => x + 1), 20_000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const now = localStamp(new Date());
    // Repeating plans done anywhere (Timeline, Today) get their next one (slice 42).
    const s = spawnRepeats(ws.planItems ?? [], () => crypto.randomUUID(), new Date().toISOString());
    const r = rollOver(ws.windows ?? [], s.items, now);
    const a = autoPlace(ws.routines?.[0] ?? defaultRoutine(), r.windows, r.items, now, crypto.randomUUID(), new Date().toISOString());
    if (!r.moved && !a.placed && !s.added) return;
    dispatch({ type: "patch", patch: { windows: refreshLabels(a.windows, a.items), planItems: a.items } });
    const parts = [r.moved && `${r.moved} unfinished plan${r.moved === 1 ? "" : "s"} rolled over.`,
      a.placed && a.window && `${a.placed} plan${a.placed === 1 ? "" : "s"} placed in ${a.window.start.slice(11)}–${a.window.end.slice(11)}.`].filter(Boolean);
    if (parts.length) setNotice({ text: parts.join(" "), at: Date.now() });
  }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  // Slice 52: offers pay out as soon as the window's plans are done (or end unearned when it ends).
  useEffect(() => {
    const s = settleOffers(ws.windows ?? [], ws.planItems ?? [], localStamp(new Date()));
    if (!s.events.length) return;
    dispatch({ type: "patch", patch: { windows: s.windows } });
    const e = s.events.find((x) => x.kind !== "moved");
    if (!e) return;
    setNotice({ at: Date.now(), text: e.kind === "earned"
      ? (e.minutes > 0 ? `✓ ${fmtMin(e.minutes)} earned in ${e.window.title}.${e.reward ? ` ${e.reward.title} ${e.reward.start.slice(11, 16)}–${e.reward.end.slice(11, 16)} is unlocked.` : " It's in your time bank."}` : `${e.window.title} done, right at its end: nothing to earn this time, nothing lost.`)
      : `${e.window.title} ended before its plans were done: no reward this time, and nothing is taken away.` });
  }, [tick, ws.windows, ws.planItems]); // eslint-disable-line react-hooks/exhaustive-deps
  return notice;
}

/**
 * Plan has two tabs (slice 41): Timeline, the bird's-eye view (Now, Next, Later, time as currency, the list), and
 * Windows, where a day is planned: plans are typed straight into the day or a window. The Notebook's pages were
 * folded in; plans saved there are unchanged. The last tab used is remembered on this device.
 */
type PlanMode = "timeline" | "windows" | "trips";
const MODES: Array<[PlanMode, string]> = [["timeline", "Timeline"], ["windows", "Windows"], ["trips", "Trips"]];
const savedMode = (): PlanMode => { try { const m = localStorage.getItem("north.plan.mode"); return m === "timeline" || m === "trips" ? m : "windows"; } catch { return "windows"; } };
export function Plan({ ws, today, focusId = null, r1 = false }: { ws: Workspace; today: string; focusId?: string | null; r1?: boolean }) {
  const notice = usePlanClock(ws);
  const [mode, setMode] = useState<PlanMode>(savedMode);
  // Slice 104: in the Release 1 layout the tab bar shows Plan's mode (Today = Windows, Timeline, Trips).
  useEffect(() => { try { dispatchEvent(new CustomEvent("north-plan-mode-now", { detail: mode })); } catch { /* not in a browser */ } }, [mode]);
  // Slice 93: Compass and search open Trips here (it moved from Workspace).
  useEffect(() => { const f = () => setMode(savedMode()); addEventListener("north-plan-mode", f); return () => removeEventListener("north-plan-mode", f); }, []);
  useEffect(() => { if (focusId && mode === "trips" && ws.trips.some((t) => t.id === focusId)) scrollToWhenReady(`rec-${focusId}`); }, [focusId, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const [openDay, setOpenDay] = useState<string | undefined>();
  const pick = (m: PlanMode) => { setMode(m); setOpenDay(undefined); try { localStorage.setItem("north.plan.mode", m); } catch { /* per-device convenience */ } };
  // Slice 57: a tapped notification opens Windows on its window's (or plan's) day, with that window or plan open.
  const [target, setTarget] = useState<OpenTarget | null>(readOpen);
  useEffect(() => { const f = () => { const t = readOpen(); if (t) setTarget(t); }; addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  useEffect(() => {
    if (!target) return;
    clearOpen();
    // Windows opens the target's day itself, so it is not rebuilt half-way through.
    setMode("windows");
  }, [target]);
  return (
    <>
      {!r1 && <div className="plan-mode" role="group" aria-label="Plan mode">
        {MODES.map(([m, label]) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => pick(m)}>{label}</button>)}
      </div>}
      {mode === "trips" ? (
        <div className="grid" data-testid="plan-trips">
          <SchengenCard ws={ws} presence={[...allPresence(ws), ...windowPresence(ws.windows ?? [], today)]} today={today} />
          <TripsEditor ws={ws} focusId={focusId} />
          <PresenceEditor ws={ws} />
        </div>
      ) : mode === "windows"
        ? <WindowsView key={openDay ?? "today"} ws={ws} today={today} notice={notice} initialDate={openDay} open={target} onOpened={() => setTarget(null)} />
        : <Timeline ws={ws} today={today} notice={notice} onOpenDay={(d) => { pick("windows"); setOpenDay(d); }} onOpenWindows={() => pick("windows")} />}
    </>
  );
}
