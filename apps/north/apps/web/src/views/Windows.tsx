import { ActionsQuick, actionsLabel } from "../components/ActionItems.tsx";
import { actionCount, withPurchases, withReceipt, type ActionItem, canRateRest, costLabel, planCostSum, setRestStatus, sumCosts, withWindowCosts } from "@north/domain";
import { CostsQuick, WindowCosts } from "../components/PlanCosts.tsx";
import { usd as usdC } from "../fmt.ts";
import { useEffect, useMemo, useRef, useState, type TextareaHTMLAttributes } from "react";
import type { Workspace } from "@north/test-fixtures";
import {
  WINDOW_LENGTHS, blocksOf, daySlots, fitTimes, earned, isRest, layoutDay, membersOf, heldBy, refreshLabels, startWindow, suggestLabel, trayFor, windowForSlot,
  parseQuickAdd, PLAN_MAX, windowOrder, reorderPlans, cyclePriority, weightedDone, windowLoad, multitaskWith, multitaskWins, clockTime, windowWhen, extendWindow, clockTarget, markScheduled, planClockIn, goalNowPlan, planGoalNext, undoGoalPlan, planClockOut, planPause, headStart, startsEarly, headStartNudge, startNudge, startFromNudge, headStartRecord, headStartLine, editSession, addSession, startNowFrom, type SessionTimes, addStopNote, needsStopNote, lastStop, planSessions, workedMin, windowClock, isClockedIn, runningNow, wonOn, fmtMin,
  needsStarter, setStarter, startRing, stopRing, showUp, ringMinutes, hasStarter, canUnlock, levelUp, stayAtLevel, missedYesterday, levelOf, showUpsOn, LEVEL_NAMES, giveChoices, giveTo,
  windowPace, windowBurn, lineStart, autoName, spanLastDay, spansOn, spanTimes, spanDays, windowPlans, type Level, type Period, daySummary, carryOver, sortPlans, PRIORITIES, STATUSES, autoTarget, moveTo, followUpLine, spawnRepeats, REPEATS,
  type MoveTarget,
  type DayBlock, type Slot, type StartOptions,
  CATEGORIES, STYLES, MIN_SLEEP_H, addDays, applyPlan, assignToWindow, briefFor, budgetOf, buildDay, categoryOf, closeWindow, compare, credit,
  currentWindow, defaultRoutine, impliedOutcome, localStamp, minutesBetween, parsePlan, stamps, stats, statusOf, unclosed, windowMinutes,
  windowScore, windowTarget, windowsOn, withStatus,
  type AlertTarget, type CarryTo, type Criterion, type DayBudget, type MustHave, type Outcome, type PlanImport, type PlanItem, type PlanStyle,
  type Routine, type TimeWindow, type WindowCategory,
} from "@north/domain";
import { useStore } from "../store.tsx";
import { Icon, Modal } from "../components/ui.tsx";
import { AlertPicker, shareCalendar } from "../components/Alerts.tsx";
import { prettyDate } from "../time.ts";
import { dismissProposal, fetchProposals } from "../cloud.ts";
import { MoveSheet, PlanSheet, Reschedule, applyDecisions, northCard, prioColor } from "./PlanParts.tsx";
import { allPresence, story } from "../derive.ts";
import { RingCard, ShowedUpCard, StarterField, StarterSheet, UnlockCard } from "./Focus.tsx";
import { notify } from "../reminders.ts";
import { QuickUpdate } from "./QuickUpdate.tsx";
import { AddTimeSheet, RealStartSheet, StopNoteSheet, stopLine } from "./StopNote.tsx";
import { SpanBanner, spanRange } from "./SpanBanner.tsx";
import { UploadCosts } from "./UploadCosts.tsx";
import { WindowPage } from "./WindowPage.tsx";
import { GoalStrip } from "../components/OnePercent.tsx";
import { GoalsForWindow } from "../components/GoalMinutes.tsx";
import { DaySummary } from "../components/DaySummary.tsx";
import { GlanceRow } from "../components/GlanceRow.tsx";
import { PayCard } from "../components/Cards.tsx";
import { movePayment, repeatRule, payNow, paymentWindow, paymentsOn, type CardPayment } from "@north/domain";
import { SchengenCard, SchengenLine } from "../components/SchengenCard.tsx";
import { StayAsk } from "../components/StayAsk.tsx";
import { useLayout } from "../layout.ts";
import { budgetStatus, glanceMoney, glanceNext, glanceOne, glanceTime, schengenKnown, schengenStatus, type Glance } from "@north/domain";
import { NewWindow } from "./NewWindow.tsx";
import { PlanAhead } from "./PlanAhead.tsx";
import type { OpenTarget } from "../route.ts";
import { CombineSheet, DayEnd, OverlapLabels, OverlapNote, RestSheet, RestStatusSheet, restStatusLabel, RewardSheet, SpendSheet, Wallet, rewardLabel, rewardTarget } from "./Currency.tsx";
import { goalDoneLine, type Goal } from "@north/domain";
import { acceptOffer, addAhead, changeRest, dropRest, postponeRest, swapRests, aheadBy, aheadDate, canCombine, combineWindows, dayOver, declineOffer, keepApart, ledger, spendBank, windowRelations } from "@north/domain";
import { Burndown, Crumbs, GiveSheet, LevelView, PacePill, SpanSheet, transition, zone } from "./Focus.tsx";
import type { Proposal } from "@north/domain";
import { EmailSheet } from "../components/EmailWindows.tsx";
import { TimeBar, TimeDashboard, TimePanel, useHourValue } from "../components/TimeMoney.tsx";
import { ledgerChip, planLedger, fmtDur as fmtEh, kindInfo } from "@north/domain";
const TIME_KIND_SHORT = (k: Parameters<typeof kindInfo>[0]) => kindInfo(k).short;
import { bulkApply, bulkDelete, canSplit, makeRecurring, nextFocus, splitRemaining, type BulkChange, type Repeat } from "@north/domain";
import { BulkPanel } from "../components/BulkPanel.tsx";
import { PlanCard } from "../components/PlanCard.tsx";
import { denseSummary, hourMarks, kindsUsed, layoutOf, PLAN_LAYOUT_KEY, timeKindOf, type PlanLayout } from "@north/domain";
import { noteWindowFocus } from "../components/EmailFollowUp.tsx";
import { scrollToWhenReady } from "../scrollTo.ts";
import { scrollPageTop } from "../shell.ts";
import { suggestZone, zoneLine, type ItemZone } from "@north/domain";
import { ZoneBar, homeZone, planInZone, toCity, toHome, windowInZone } from "../components/TimeZone.tsx";

const uid = () => crypto.randomUUID();
const nowISO = () => new Date().toISOString();
const pct = (x: number | null) => (x === null ? "—" : `${Math.round(x * 100)}%`);
const hrs = (min: number) => `${Math.round((min / 60) * 10) / 10} h`;
const time = (stamp: string) => stamp.slice(11, 16);
const formatMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`);
const left = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}` : `${min} min`);
const DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
/** A plan's text cut for a message or a button name (plans can be 2,000 characters). */
const short = (t: string, n = 60) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
/** One line that grows as you type; Enter adds, Shift+Enter starts a new line. */
function PlanText({ onEnter, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { onEnter: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const t = ref.current; if (t) { t.style.height = "auto"; t.style.height = `${Math.min(t.scrollHeight, 240)}px`; } }, [rest.value]);
  return <textarea ref={ref} rows={1} maxLength={PLAN_MAX} {...rest} className={`grow ${rest.className ?? ""}`}
    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); onEnter(); } }} />;
}

/** Ticks every 20 s so the live window, countdown and "ended" banner stay current. */
function useNow(): string {
  const [now, setNow] = useState(() => localStamp(new Date()));
  useEffect(() => { const t = setInterval(() => setNow(localStamp(new Date())), 20_000); return () => clearInterval(t); }, []);
  return now;
}

/**
 * Windows mode (slice 32, ADR-0019): the day as time windows around the owner's must-haves, each
 * with success criteria and plans, alerts before it closes, a close-out that decides where every
 * unfinished plan goes, analysis against 85%, planning styles, a what-if, and Claude round trips.
 */
/** Slice 110: when a done plan finished, "HH:MM". */
const doneAtOf = (i: PlanItem) => (i.doneAt ?? i.clock?.out ?? "").slice(11, 16);

/** Slice 131: the last Paid or Move date, with what was there before it. */
type PayUndo = { text: string; cardPayments: CardPayment[]; transactions: Workspace["transactions"]; after: CardPayment[] };
let lastPayUndo: PayUndo | null = null;

export function WindowsView({ ws, today: todayProp, notice, initialDate, open: openTarget, onOpened }: { ws: Workspace; today: string; notice?: { text: string; at: number } | null; initialDate?: string; open?: OpenTarget | null; onOpened?: () => void }) {
  const { dispatch } = useStore();
  const now = useNow();
  // Slice 46: open past midnight, today moves on with the clock.
  const today = now.slice(0, 10) > todayProp ? now.slice(0, 10) : todayProp;
  const routine: Routine = ws.routines?.[0] ?? defaultRoutine();
  const windows = ws.windows ?? [];
  const items = ws.planItems ?? [];
  const [date, setDate] = useState(initialDate ?? today);
  const lastToday = useRef(today);
  useEffect(() => { if (lastToday.current !== today) { const prev = lastToday.current; lastToday.current = today; setDate((d) => (d === prev ? today : d)); } }, [today]);
  // Planning in Windows (slice 41): quick add, the plan sheet, rescheduling, and the daily prompt about unfinished plans.
  const [qa, setQa] = useState("");
  const [pdrag, setPdrag] = useState<{ id: string; over: string | null; after: boolean; win?: string } | null>(null);
  // Slice 151: select many plans (null: not selecting), Undo for every change made here, More, rename.
  const [sel, setSel] = useState<string[] | null>(null);
  const [toast, setToast] = useState<{ text: string; windows: TimeWindow[]; items: PlanItem[]; at: number } | null>(null);
  const [moreOf, setMoreOf] = useState<string | null>(null);
  const [moreRepeat, setMoreRepeat] = useState<Repeat>("weekly");
  const [renaming, setRenaming] = useState<{ id: string; text: string } | null>(null);
  const [kfocus, setKfocus] = useState<string | null>(null);
  // Slice 152: Cards or the dense Timeline, saved on this device only; windows folded in the timeline.
  const [layout, setLayoutState] = useState<PlanLayout>(() => { try { return layoutOf(localStorage.getItem(PLAN_LAYOUT_KEY)); } catch { return "cards"; } });
  const setLayout = (l: PlanLayout) => { setLayoutState(l); try { localStorage.setItem(PLAN_LAYOUT_KEY, l); } catch { /* this device only */ } };
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const press = useRef<{ t: number; fired: boolean } | null>(null);
  const [qaStarter, setQaStarter] = useState(""), [qaStarterOn, setQaStarterOn] = useState(false);
  const [addTo, setAddTo] = useState<string | null>(null);
  const [sheet, setSheet] = useState<{ id: string; isNew?: boolean } | null>(null);
  // Slice 150: time as currency (mini bar and dashboard).
  const [tcOpen, setTcOpen] = useState(false);
  const hour = useHourValue(ws, today);
  const [resched, setResched] = useState<null | "carry" | "day">(null);
  const carry = useMemo(() => carryOver(items, today), [items, today]);
  useEffect(() => {
    if (!carry.length) return;
    let asked: string | null = null;
    try { asked = localStorage.getItem("north.plan.carryAsked"); } catch { /* storage unavailable */ }
    if (asked === today) return;
    try { localStorage.setItem("north.plan.carryAsked", today); } catch { /* storage unavailable */ }
    setResched("carry");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today]);
  const [open, setOpen] = useState<{ id: string; isNew?: boolean } | null>(null);
  // Slice 66: a window over several days opens as one page of its days.
  const [page, setPage] = useState<string | null>(null);
  // Slice 86: leaving a changed window is when NORTH asks whether to email it.
  const focusId = page ?? open?.id ?? null;
  useEffect(() => { noteWindowFocus(focusId); }, [focusId]);
  useEffect(() => () => noteWindowFocus(null), []);
  const [closing, setClosing] = useState<string | null>(null);
  const [editRoutine, setEditRoutine] = useState(false);
  const [tab, setTab] = useState<"did" | "style" | "claude">("did");
  const [msg, setMsg] = useState<string | null>(null);
  // Slices 51–52: combine preview, its undo, and the reward / spend sheets.
  const [combine, setCombine] = useState<{ a: string; b: string } | null>(null);
  // Slice 102: the rest from the time bank (or reward) being managed.
  const [resting, setResting] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ text: string; windows: TimeWindow[]; items: PlanItem[] } | null>(null);
  // Slice 124: Do it now and Plan it say what they did right under the goal strip, with Undo.
  const [goalUndo, setGoalUndo] = useState<{ text: string; planId: string; windowId: string | null; back: string } | null>(null);
  const [rewardFor, setRewardFor] = useState<string | null>(null);
  // Slice 131: Paid and Move date say what they did, with Undo.
  // Kept for the session (like an import's Undo), so it is still there after a tab switch, until anything else changes the payments.
  const [payUndoState, setPayUndoState] = useState<PayUndo | null>(lastPayUndo);
  const setPayUndo = (u: PayUndo | null) => { lastPayUndo = u; setPayUndoState(u); };
  const payUndo = payUndoState && payUndoState.after === ws.cardPayments ? payUndoState : null;
  const [spending, setSpending] = useState(false);
  // Windows v2 (slice 39): empty windows NORTH once generated from the routine are no longer shown.
  const visible = windows.filter((w) => !w.level && !(w.source === "routine" && !w.must && w.category === "growth" && !w.closed && w.itemIds.length === 0 && w.criteria.length === 0 && !membersOf(w, items).length));
  const day = windowsOn(visible, date);
  const live = currentWindow(visible.filter((w) => !isRest(w)), now) ?? currentWindow(visible, now);
  const ended = unclosed(visible, now).filter((w) => w.date >= addDays(today, -2) && !isRest(w) && (heldBy(w, items).length > 0 || w.criteria.length > 0));
  const [startOpen, setStartOpen] = useState<null | { rest: boolean }>(null);
  const [settings, setSettings] = useState(false);
  const [placing, setPlacing] = useState<string | null>(null);
  // Slice 77: the action items quick view, for a plan or a window.
  const [actionsOf, setActionsOf] = useState<{ kind: "plan" | "window"; id: string } | null>(null);
  const [costsOf, setCostsOf] = useState<string | null>(null);
  const [restCostsOf, setRestCostsOf] = useState<string | null>(null);
  const [restStatusOf, setRestStatusOf] = useState<string | null>(null); // slice 106: how a rest went // fix 2026-12-24: a rest window's own costs        // slice 81: a plan's costs
  const [winCostsOf, setWinCostsOf] = useState<string | null>(null);  // slice 81: a window's costs
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  // Design A (slice 44): levels, the give-it-a-window choice, span windows, which rows show their plans, the composer's target.
  const [level, setLevelState] = useState<Level | null>(null);
  const [giving, setGiving] = useState<string | null>(null);
  const [giveNote, setGiveNote] = useState<string | null>(null);
  const [span, setSpan] = useState<{ id?: string; period?: Period } | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [showClosed, setShowClosed] = useState(true);
  const [ahead, setAhead] = useState(false);
  // Slice 125: the glance row's sheets (Today at a glance, or 1% today).
  const [glanceSheet, setGlanceSheet] = useState<null | "details" | "one">(null);
  const [schOpen, setSchOpen] = useState(false);
  const r1Layout = useLayout() === "r1";
  /** Slice 84: the Email windows sheet (a window id when it opened from that window). */
  const [emailFor, setEmailFor] = useState<{ windowId?: string } | null>(null);
  const [upload, setUpload] = useState(false);   // slice 71
  const [newWin, setNewWin] = useState<{ date: string; atMonth?: boolean } | null>(null);   // slice 67: the New window flow
  const [openClosed, setOpenClosed] = useState<Set<string>>(() => new Set());
  // Slice 57–58: what a tapped notification opens: an ended window's close-out, else the quick update.
  const [quick, setQuick] = useState<{ windowId?: string; planId?: string } | null>(null);
  const showWindow = (w: TimeWindow) => {
    setDate(w.date); setExpanded((x) => new Set(x).add(w.id));
    setTimeout(() => document.querySelector(`[data-window-id="${w.id}"]`)?.scrollIntoView({ block: "center" }), 60);
  };
  const [addFor, setAddFor] = useState<{ due: string; label: string } | null>(null);
  const [fit, setFit] = useState<{ itemId: string; text: string } | null>(null);
  useEffect(() => {
    const f = (e: PopStateEvent) => setLevelState(((e.state as { northLevel?: Level } | null)?.northLevel) ?? null);
    addEventListener("popstate", f); return () => removeEventListener("popstate", f);
  }, []);
  /** Open a level (the back button returns) or go back to the day. */
  const goLevel = (l: Level | null, d?: string) => {
    if (d) setDate(d);
    try {
      if (l) history.pushState({ ...(history.state ?? {}), northLevel: l }, "");
      else if ((history.state as { northLevel?: Level } | null)?.northLevel) history.replaceState({ ...history.state, northLevel: null }, "");
    } catch { /* history unavailable */ }
    setLevelState(l); setAddFor(null); if (l) setMsg(null);
    scrollPageTop();
  };
  const focusComposer = () => setTimeout(() => document.getElementById("qa-input")?.focus(), 0);
  const save = (patch: { windows?: TimeWindow[]; items?: PlanItem[]; routine?: Routine }) => {
    // A repeating plan marked done gets its next one straight away (slice 42).
    if (patch.items) patch = { ...patch, items: spawnRepeats(patch.items, uid, nowISO()).items };
    const nextItems = patch.items ?? items;
    // Windows saved with a start still ahead are set for later, so they are clocked in (slice 44).
    const nextWindows = patch.windows || patch.items ? refreshLabels(markScheduled(windows, patch.windows ?? windows, localStamp(new Date())), nextItems) : undefined;
    dispatch({ type: "patch", patch: { ...(nextWindows ? { windows: nextWindows } : {}), ...(patch.items ? { planItems: patch.items } : {}), ...(patch.routine ? { routines: [patch.routine] } : {}) } });
  };
  /** Slice 151: a change made here, with Undo back to how it was. */
  const act = (next: { windows?: TimeWindow[]; items?: PlanItem[] }, text: string) => { setToast({ text, windows, items, at: Date.now() }); save(next); };
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast((x) => (x?.at === toast.at ? null : x)), 10_000); return () => clearTimeout(t); }, [toast?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  // Slice 151: keyboard on a computer: J/K move, Enter opens, Space selects, C completes, Esc clears.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (e.metaKey || e.ctrlKey || e.altKey || (t && (t.closest("input,textarea,select,[contenteditable=true],[role=dialog],dialog") || t.tagName === "BUTTON" && e.key !== "Escape" && (e.key === "Enter" || e.key === " ")))) return;
    if (document.querySelector("[role=dialog],dialog[open]")) return;
    const ids = [...document.querySelectorAll<HTMLElement>("[data-testid=win-plan][data-plan-id]")].map((x) => x.dataset.planId!);
    const k = e.key.toLowerCase();
    if (k === "j" || k === "k") { const n = nextFocus(ids, kfocus && ids.includes(kfocus) ? kfocus : null, k === "j" ? 1 : -1); setKfocus(n);
      if (n) document.querySelector(`[data-plan-id="${n}"]`)?.scrollIntoView({ block: "nearest" }); e.preventDefault(); return; }
    if (e.key === "Escape") { if (sel !== null) { setSel(null); e.preventDefault(); } else if (kfocus) setKfocus(null); return; }
    if (!kfocus || !ids.includes(kfocus)) return;
    if (e.key === "Enter") { setSheet({ id: kfocus }); e.preventDefault(); }
    else if (e.key === " ") { setSel((x) => { const cur = x ?? []; return cur.includes(kfocus) ? cur.filter((y) => y !== kfocus) : [...cur, kfocus]; }); e.preventDefault(); }
    else if (k === "c") { const it = items.find((i) => i.id === kfocus); if (it && statusOf(it) !== "done") toggle(kfocus); e.preventDefault(); }
  };
  useEffect(() => { const h = (e: KeyboardEvent) => keyRef.current(e); document.addEventListener("keydown", h); return () => document.removeEventListener("keydown", h); }, []);
  useEffect(() => { if (!moreOf) return; const h = (e: PointerEvent) => { if (!(e.target as HTMLElement | null)?.closest?.(".row-more-wrap")) setMoreOf(null); };
    document.addEventListener("pointerdown", h); return () => document.removeEventListener("pointerdown", h); }, [moreOf]);
  const pick = (id: string) => setSel((x) => { const cur = x ?? []; return cur.includes(id) ? cur.filter((y) => y !== id) : [...cur, id]; });
  useEffect(() => {
    if (!openTarget) return;
    onOpened?.();
    const w = openTarget.kind === "window" ? windows.find((x) => x.id === openTarget.id) : undefined;
    const p = openTarget.kind === "plan" ? items.find((x) => x.id === openTarget.id) : undefined;
    if (!w && !p) { setMsg("That reminder's window or plan is no longer in NORTH."); return; }
    if (w?.level === "span") { setPage(w.id); return; }   // slice 73: a window over several days opens its page
    const home = w ?? windows.find((x) => x.id === p!.windowId);
    if (home) showWindow(home); else if (p!.due) setDate(p!.due);
    if (w && !w.closed && w.end <= localStamp(new Date()) && (heldBy(w, items).length > 0 || w.criteria.length > 0)) { setClosing(w.id); return; }
    if (w?.closed) { setMsg(`${w.title} (${windowWhen(w)}) is already closed.`); return; }
    setQuick(w ? { windowId: w.id } : { planId: p!.id });
  }, [openTarget?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  // Roll-over and auto-placement run in Plan (usePlanClock) for every mode; their notices show here.
  useEffect(() => { if (notice) setMsg(notice.text); }, [notice]);
  const slots = daySlots(routine, date);
  // Slice 61: closed windows leave the day's timeline for their own section below it.
  const entries = layoutDay(day.filter((w) => !w.closed), slots);
  const closedDay = day.filter((w) => w.closed).sort((a, b) => a.start.localeCompare(b.start));
  // Free time that has already gone by today is folded away (slice 44: less on screen).
  const [showEarlier, setShowEarlier] = useState(false);
  const isPastSlot = (sl: Slot) => date === today && sl.end <= now;
  const earlier = entries.filter((e) => e.kind === "slot" && isPastSlot(e.slot)).length;
  const tray = trayFor(items, windows, date).filter((i) => date <= today || !i.due || i.due === date || i.due <= today);   // slice 69: a later plan does not roll onto the days after it before its day comes
  const target = (wid: string) => windows.find((w) => w.id === wid);
  const place = (itemId: string, wid: string) => { save(assignToWindow(windows, items, itemId, wid)); setPlacing(null); const w = target(wid); if (w) setMsg(`Added to ${w.title} (${time(w.start)}–${time(w.end)}).`); };
  const fillSlot = (slot: Slot, itemId?: string) => {
    const w = windowForSlot(routine, slot, uid(), nowISO());
    const ws2 = [...windows, w];
    save(itemId ? assignToWindow(ws2, items, itemId, w.id) : { windows: ws2 });
    if (!itemId) setOpen({ id: w.id, isNew: true });
    return w;
  };
  const todayDone = [...new Set(day.filter((w) => !isRest(w)).flatMap((w) => heldBy(w, items)))];
  const rolled = items.filter((i) => i.log?.some((l) => l.outcome === "carried" && l.at.slice(0, 10) === date)).length;
  const money = earned(items, date, date);
  const won = wonOn(windows, items, date);
  const shows = showUpsOn(items, date);
  const liveMembers = live ? membersOf(live, items) : [];
  const liveDone = liveMembers.filter((i) => statusOf(i) === "done").length;
  const liveLeft = live ? minutesBetween(now, live.end) : 0;
  const dayPlans = items.filter((i) => i.due === date && !i.dropped && i.kind !== "north");
  // FEAT-PLAN-002 Figure 1: the card for the window in focus: the one running now, else the next one today, else the day's first open one.
  const cardW = (date === today && live && !isRest(live) ? live : undefined)
    ?? day.filter((w) => !isRest(w) && !w.closed && !w.reward && w.end > now).sort((a, b) => a.start.localeCompare(b.start))[0]
    ?? day.filter((w) => !isRest(w) && !w.reward).sort((a, b) => a.start.localeCompare(b.start))[0];
  const cardMem = cardW ? windowOrder(cardW.closed ? heldBy(cardW, items) : membersOf(cardW, items)) : [];
  const summary = daySummary(dayPlans);
  const parsed = qa.trim() ? parseQuickAdd(qa, today) : null;
  const addWin = addTo ? windows.find((w) => w.id === addTo) : undefined;
  const nextAuto = date === today ? autoTarget(routine, windows, now) : null;
  const toggle = (id: string) => { const t = items.find((i) => i.id === id); const was = t ? statusOf(t) === "done" : false;
    act({ items: items.map((i) => (i.id === id ? withStatus(i, was ? "committed" : "done", localStamp(new Date())) : i)) }, `${short(t?.text ?? "Plan", 40)} ${was ? "is open again" : "done"}.`); };
  const liveTarget = date === today && live && !isRest(live) && !live.closed ? live : undefined;
  const quickAdd = () => {
    if (!parsed || !parsed.text) return;
    const due = parsed.due === null ? undefined : parsed.due ?? (addWin?.level ? spanLastDay(addWin) : addFor ? addFor.due : addWin?.date ?? date);
    const it: PlanItem = { id: uid(), kind: "task", text: parsed.text, ...(due ? { due } : {}), ...(parsed.start ? { start: parsed.start } : {}), ...(parsed.time ? { time: parsed.time } : {}),
      ...(parsed.durationMin ? { durationMin: parsed.durationMin } : {}), ...(parsed.priority ? { priority: parsed.priority } : {}), ...(parsed.category ? { category: parsed.category } : {}),
      ...(parsed.repeat ? { repeat: parsed.repeat } : {}), ...(qaStarter.trim() ? { habit: { starter: qaStarter.trim().slice(0, 120) } } : {}), status: "committed", createdAt: nowISO() };
    // Into the chosen window; else the window that covers its start time on that day; else it waits (today: auto-placed).
    const at = due && parsed.start ? `${due}T${parsed.start}` : null;
    // Typed with no day or time while a window runs: it goes into the window you are in (slice 44).
    const into = addWin && (addWin.level || addWin.date === due) ? addWin
      : at ? windows.find((w) => !w.closed && !isRest(w) && !w.level && w.date === due && w.start <= at && at < w.end)
      : !addFor && parsed.due === undefined && liveTarget && due === today ? liveTarget : undefined;
    const next = [...items, it];
    const placed = into ? assignToWindow(windows, next, it.id, into.id) : { windows, items: next };
    // A week / month / year window keeps the plan's day (its last day unless one was typed).
    if (into?.level) placed.items = placed.items.map((i) => (i.id === it.id ? { ...i, due: parsed.due ?? spanLastDay(into) } : i));
    save(into ? placed : { items: next });
    setQa(""); setQaStarter(""); setQaStarterOn(false);
    // Too much for the time left: say so and offer the next window.
    if (into && !into.level) {
      const load = windowLoad(into, membersOf(into, placed.items).filter((i) => statusOf(i) !== "done")).minutes;
      const cap = Math.max(0, minutesBetween(into.start > now ? into.start : now, into.end));
      if (load > cap) { setFit({ itemId: it.id, text: `${into.title} is full: ${formatMin(load)} planned in ${formatMin(cap)} left.` }); setMsg(null); return; }
    }
    setFit(null);
    setMsg(into ? `Added to ${into.title}${into.level ? "" : ` (${time(into.start)}–${time(into.end)})`}.` : !due ? `Added to Later: give it a day in Timeline when you are ready.`
      : due !== date ? `Added to ${prettyDate(due, true)}.` : nextAuto && due === today && routine.autoPlace !== false ? `Added. It goes into a window at ${time(nextAuto.at <= now ? now : nextAuto.at)} unless you place it.` : "Added.");
  };
  const doMove = (id: string, t: MoveTarget) => {
    const r = moveTo(windows, items, id, t, now);
    save(r); setMoving(null);
    const when = t.date ? `${new Date(`${t.date}T12:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}${t.start ? ` at ${t.start}` : ""}` : "Later";
    setMsg(`Moved to ${when}${r.window ? ` · in ${r.window.title}` : ""}${t.waiting ? " · waiting" : ""}${t.remind && t.date ? " · reminder set" : ""}.`);
  };
  // Clock in and out (slice 44).
  const swipe = useRef<{ x: number; y: number } | null>(null);
  // Clock in and out of plans (slice 45): any number of plans run at once, in any window today (slices 48–49). Stop ends a session (not done); only Complete marks it done (slice 63).
  // The 2-minute start (slice 46): asked once per plan, then the ring runs on clock in.
  const [starterFor, setStarterFor] = useState<{ id: string; editing: boolean } | null>(null);
  const [showed, setShowed] = useState<string | null>(null);
  // Slice 63: Stop ends the session without marking the plan done, then asks for a stop note.
  const [stopFor, setStopFor] = useState<string | null>(null);
  const ringFor = (i: PlanItem) => (missedYesterday(i, today) ? 2 : ringMinutes(i));
  // Slice 113: the real start. After ▶ the owner can say the work began earlier; any session can be fixed later.
  const [fixOffer, setFixOffer] = useState<string | null>(null);
  const [fixStart, setFixStart] = useState<string | null>(null);
  const [noteAfter, setNoteAfter] = useState<string | null>(null);
  // Slice 141 (PBI 48): ▶ only clocks in now, so a plan on a past day logs its time with Started and Ended.
  const [addTimeFor, setAddTimeFor] = useState<string | null>(null);
  // Slice 142: ▶ on a later day asks first, then moves the plan to today and clocks in.
  const [startNowFor, setStartNowFor] = useState<string | null>(null);
  // Slice 117: closing "When did you start?" after ⏸ goes on to the stop note.
  const closeFix = () => { const id = noteAfter; setFixStart(null); setNoteAfter(null); if (id) setStopFor(id); };
  const doFixSession = (id: string, k: number, t: SessionTimes): string | null => {
    try {
      const r = editSession(items, windows, id, k, t, now);
      save(r); const it = r.items.find((x) => x.id === id)!;
      setMsg(`${short(it.text)}: ${t.out ? `session set to ${t.in.slice(11, 16)}–${t.out.slice(11, 16)}` : `started at ${t.in.slice(11, 16)}`}. ${fmtMin(workedMin(it, now))} worked in all.${goalLine(r, id)}`);
      setFixOffer(null); return null;
    } catch (e) { return e instanceof Error ? e.message : "That time can't be used"; }
  };
  const doPlanIn = (id: string, base: PlanItem[] = items) => {
    const i = base.find((x) => x.id === id); if (!i) return;
    const r = planClockIn(base, windows, id, now);
    save({ items: hasStarter(i) ? startRing(r.items, id, nowISO(), ringFor(i)) : r.items, windows: r.windows });
    setShowed(null); setFixOffer(id);
    const w = r.window;
    const others = items.filter((x) => x.id !== id && isClockedIn(x)).length;
    const head = others ? `${others} other plan${others === 1 ? "" : "s"} still running. ` : "";
    setMsg(`${head}Clocked in to ${short(i.text)} at ${time(now)}${!w ? "" : now.slice(0, 16) < w.start ? `, ${fmtMin(minutesBetween(now.slice(0, 16), w.start))} before ${short(w.title, 30)} starts. It ends at ${time(w.end)}` : `${r.lateMin > 0 ? `, ${fmtMin(r.lateMin)} late` : ", on time"}. ${fmtMin(r.leftMin)} left before you clock out at ${time(w.end)}`}.`);
  };
  const ringEnd = (id: string) => {
    const i = items.find((x) => x.id === id); if (!i?.habit?.ringAt) return;
    save({ items: showUp(stopRing(items, id), id, today) }); setShowed(id);
    try { navigator.vibrate?.(200); } catch { /* no vibration */ }
    void notify("✓ You showed up", `${short(i.text)}: ${i.habit.ringMin ?? 2} minutes done. Keep going or stop here.`, `showup-${id}`, "#/plan");
  };
  const doStopHere = (id: string) => {
    const i = items.find((x) => x.id === id);
    const next = planPause(items, id, now), s = next.find((x) => x.id === id)?.clock;
    // Slice 117 (owner 2026-12-27): every ⏸ first confirms when the work began; the stop note follows.
    save({ items: next }); setShowed(null); setFixStart(id); setNoteAfter(id);
    setMsg(`Stopped ${short(i?.text ?? "the plan")} at ${time(now)}${s?.out ? ` after ${fmtMin(Math.max(0, minutesBetween(s.in, s.out)))}` : ""}. Not complete: it stays in the window.${s?.out && minutesBetween(s.in, s.out) >= 2 ? " Today's show-up counts." : ""}`);
  };
  // Slice 123: a goal added to a window as a plan of so many minutes, linked to the goal.
  const doAddGoal = (g: Goal, min: number) => {
    const w = addWin; if (!w) return;
    const it: PlanItem = { id: uid(), kind: "task", text: g.name, due: w.date, durationMin: min, goalId: g.id, status: "committed", createdAt: nowISO() };
    save(assignToWindow(windows, [...items, it], it.id, w.id));
    setAddTo(null); setMsg(`${short(g.name)}: ${fmtMin(min)} added to ${w.title}.`);
  };
  const goalLine = (r: { items: PlanItem[] }, id: string) => { const l = goalDoneLine(ws.goals ?? [], r.items, id, today); return l ? ` ${l}` : ""; };
  const doPlanOut = (id: string) => {
    const i = items.find((x) => x.id === id); if (!i) return;
    const r = planClockOut(items, windows, id, now); save(r);
    const w = r.windows.find((x) => x.id === i.windowId);
    const c = w ? windowClock(w, r.items) : null;
    setMsg(`${short(i.text)} complete at ${time(now)}.${c?.outAt ? ` ${w!.title}: ${c.line}.` : ""}${goalLine(r, id)}`);
    // Slices 115 and 117 (owner 2026-12-27): every ✓ after ▶ confirms when the work really began.
    if (planSessions(r.items.find((x) => x.id === id)!).at(-1)?.out) { setFixStart(id); setNoteAfter(null); }
  };
  // Slice 51: combine two overlapping windows into the earlier one (undo puts both back).
  const doCombine = (a: string, b: string) => {
    const r = combineWindows(windows, items, a, b);
    setUndo({ text: `Combined. ${r.moved} plan${r.moved === 1 ? "" : "s"} moved into ${short(r.kept.title, 40)}.`, windows, items });
    save({ windows: r.windows, items: r.items }); setCombine(null);
  };
  // Slice 52: the day's time ledger, the offer, rewards and the time bank.
  const dayIsOver = dayOver(windows, date, now) && date <= today;
  const book = ledger(windows, items, date, date < today ? `${date}T23:59` : now);
  const glanceOn = r1Layout && date === today;
  // Slice 126 (PBI 40): Schengen days on Today while in the area or a visit is near.
  const schPresence = glanceOn ? allPresence(ws, { today }) : [];
  const schSt = glanceOn ? schengenStatus(schPresence, today) : null;
  // Slice 131 (PBI 38.4): a card payment lands on its day, on top of the first open window that day, else on Today.
  const pays = ws.cardPayments ?? [];
  const dayPays = paymentsOn(pays, date, today);
  const payWins = visible.map((w) => ({ id: w.id, date: w.date, start: w.start, rest: isRest(w), closed: !!w.closed }));
  const homeOf = new Map(dayPays.map((p) => [p.id, paymentWindow(p, payWins, today)]));
  const cardName = (id: string) => ws.accounts.find((a) => a.id === id)?.name ?? "card";
  const payCard = (p: CardPayment) => <PayCard key={p.id} p={p} ws={ws} today={today}
    onPaid={() => {
      const r = payNow(pays, ws.transactions, p.id, today, nowISO());
      if (!r) return;
      setPayUndo({ text: `Paid: ${usdC(p.amountMinor)} from ${cardName(p.fromId)} to ${cardName(p.cardId)}. Checking and what you owe are updated.`, cardPayments: pays, transactions: ws.transactions, after: r.payments });
      dispatch({ type: "patch", patch: { cardPayments: r.payments, transactions: r.transactions } });
    }}
    onMove={(d) => {
      const moved = movePayment(pays, p.id, d);
      setPayUndo({ text: `Card payment moved to ${prettyDate(d)}.`, cardPayments: pays, transactions: ws.transactions, after: moved });
      dispatch({ type: "patch", patch: { cardPayments: moved } });
    }} />;
  const todayPay = glanceOn ? paymentsOn(pays, today, today)[0] : undefined;
  const glance: Glance | null = glanceOn ? {
    time: glanceTime(book),
    money: glanceMoney(budgetStatus(ws.dayBudget, withWindowCosts(items, windows, ws.dayCosts), today)),
    one: glanceOne(ws.goals ?? [], items, today),
    next: glanceNext(visible, today, now, routine.dayEnd ?? null),
  } : null;
  const doAccept = (wid: string, choice: Parameters<typeof acceptOffer>[4], toCal: boolean) => {
    const r = acceptOffer(windows, items, wid, now, choice, uid(), nowISO());
    save({ windows: r.windows }); setRewardFor(null);
    setMsg(r.reward ? `You're in: finish by ${time(r.offer.target)} to unlock ${short(r.reward.title, 40)} (${fmtMin(r.offer.minutes)}).` : `You're in: finish by ${time(r.offer.target)} and ${fmtMin(r.offer.minutes)} go into your time bank.`);
    if (toCal && r.reward) void shareCalendar([rewardTarget(r.reward)], `north-reward-${r.reward.title}`).then((m) => m && setMsg(m));
  };
  const doSpend = (minutes: number, activity: string, start: string) => {
    const r = spendBank(windows, items, date, now, minutes, activity, start, uid(), nowISO());
    save({ windows: r.windows }); setSpending(false);
    setMsg(`${short(r.reward.title, 40)} · ${time(r.reward.start)}–${time(r.reward.end)} from your time bank. Enjoy.`);
  };
  const nudged = useRef(new Set<string>());
  useEffect(() => {
    if (date !== today) return;
    // One nudge 15 minutes before an offer's target; one end-of-day summary.
    for (const w of windows) {
      const o = w.offer;
      if (o?.status !== "accepted" || nudged.current.has(w.id)) continue;
      const to = minutesBetween(now, o.target);
      if (to > 0 && to <= 15) { nudged.current.add(w.id); void notify(`${to} min to your reward`, `Finish ${short(w.title, 40)} by ${time(o.target)} for the full ${fmtMin(o.minutes)}.`, `offer-${w.id}`, "#/plan"); }
    }
    if (dayIsOver) {
      let seen = false; try { seen = localStorage.getItem("north.dayend") === today; localStorage.setItem("north.dayend", today); } catch { /* notify once per session */ }
      if (!seen && !nudged.current.has("dayend")) { nudged.current.add("dayend"); void notify("Your day in NORTH", `${fmtMin(book.done)} of ${fmtMin(book.scheduled)} done · ${fmtMin(book.banked + book.extras + book.rewards)} earned.`, `dayend-${today}`, "#/plan"); }
    }
  }, [now, date, today, dayIsOver]); // eslint-disable-line react-hooks/exhaustive-deps
  const doExtend = (id: string, m: number) => {
    const r = extendWindow(windows, id, m);
    if (r.clash) { setMsg(`Can't add ${m} min: ${r.clash.title} starts at ${time(r.clash.start)}.`); return; }
    save({ windows: r.windows }); setMsg(`Extended to ${time(r.windows.find((w) => w.id === id)!.end)}.`);
  };
  const badge = (i: PlanItem) => followUpLine(i) ?? (i.repeat ? `↻ ${REPEATS.find((r) => r.id === i.repeat)!.label.toLowerCase()}` : "");
  const schengenLeft = (() => { try { return story(ws, today).schengenRemaining; } catch { return 90; } })();
  const sheetItem = sheet ? items.find((i) => i.id === sheet.id) : undefined;
  const reschedItems = resched === "carry" ? carry : resched === "day" ? sortPlans(dayPlans) : [];
  const openW = open ? windows.find((w) => w.id === open.id) : undefined;
  const closeW = closing ? windows.find((w) => w.id === closing) : undefined;

  const composer = (
      <form className="card qa" aria-label="Add a plan" data-testid="quick-add" onSubmit={(e) => { e.preventDefault(); quickAdd(); }}>
        <div className="qa-row">
          <label className="sr-only" htmlFor="qa-input">New plan</label>
          <PlanText id="qa-input" aria-label="New plan" value={qa} onChange={(e) => setQa(e.target.value)} enterKeyHint="done" autoComplete="off" onEnter={() => { if (parsed?.text) quickAdd(); }}
            placeholder={addWin ? `Add to ${addWin.title}…` : addFor ? `Add for ${addFor.label}…` : liveTarget ? `Add to ${liveTarget.title}…` : "Add a plan, e.g. Call bank 10:30"} />
          <button className="btn primary" type="submit" disabled={!parsed?.text}>Add</button>
        </div>
        {(parsed || addWin || addFor) && (
          <div className="qa-chips" data-testid="qa-preview" aria-live="polite">
            {addWin && <button type="button" className="qa-chip win" onClick={() => setAddTo(null)} aria-label={`Adding to ${addWin.title}; tap to stop`}>→ {addWin.title} ✕</button>}
            {!addWin && addFor && <button type="button" className="qa-chip win" onClick={() => setAddFor(null)} aria-label={`Adding for ${addFor.label}; tap to stop`}>→ {addFor.label} ✕</button>}
            {parsed?.text && <span className="qa-chip text ptext">{parsed.text}</span>}
            {parsed?.due !== undefined && <span className="qa-chip">{parsed.due === null ? "Later" : prettyDate(parsed.due, true)}</span>}
            {parsed?.start && <span className="qa-chip">{parsed.start}{parsed.time ? `–${parsed.time}` : ""}</span>}
            {!parsed?.start && parsed?.time && <span className="qa-chip">by {parsed.time}</span>}
            {parsed?.durationMin && <span className="qa-chip">{formatMin(parsed.durationMin)}</span>}
            {parsed?.priority && <span className="qa-chip" style={{ borderColor: prioColor(parsed.priority) }}>{PRIORITIES.find((x) => x.id === parsed.priority)!.label}</span>}
            {parsed?.category && <span className="qa-chip">#{parsed.category}</span>}
            {parsed?.repeat && <span className="qa-chip">↻ {REPEATS.find((r) => r.id === parsed.repeat)!.label}</span>}
          </div>)}
        {parsed?.text && (qaStarterOn
          ? <StarterField id="qa-starter" text={parsed.text} value={qaStarter} onChange={setQaStarter} />
          : <button type="button" className="chip qa-starter-add" data-testid="qa-starter-add" onClick={() => setQaStarterOn(true)}>+ 2-min start</button>)}
        <details className="qa-help-wrap"><summary className="small muted">How to type a plan</summary><p className="small muted qa-help">Type naturally: a time (10:30 or 9-11am), a length (30m, 1h), !high or !low, #category, tomorrow, a weekday, next week, a date (dec 20, 12/20), every day / weekday / week / month, or later.</p></details>
      </form>
  );
  // Slice 119: free time before the next window, with the owner's own head start record as the reason.
  const nudge = date === today ? headStartNudge(windows, items, now) : null;
  // Slice 147 (asks review step 4): a window under way for 10 minutes with nothing timing asks "Working on …?".
  const [askNo, setAskNo] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem("north.nudge.start.no") ?? "[]") as string[]; } catch { return []; } });
  const [askPick, setAskPick] = useState<string | null>(null);
  const ask = date === today ? startNudge(windows, items, now, askNo) : null;
  const askNotYet = (wid: string) => { const next = [...askNo.filter((x) => x !== wid), wid].slice(-50); setAskNo(next); try { localStorage.setItem("north.nudge.start.no", JSON.stringify(next)); } catch { /* per device */ } };
  const askStart = (id: string, at: string) => {
    const it = items.find((x) => x.id === id); if (!it) return;
    const r = startFromNudge(items, windows, id, at, now); save(r);
    const from = at.slice(0, 16) < now.slice(0, 16) ? at : now;
    setMsg(`${short(it.text)}: clocked in from ${time(from)}${from !== now ? `, ${fmtMin(Math.max(0, minutesBetween(from, now)))} so far` : ""}. ⏸ or ✓ when you stop.`);
  };
  /** Slice 152: one window in the dense timeline: an hour gutter, a header that folds it, and a chip per plan. */
  const denseRow = (w: TimeWindow) => {
    const mem = w.closed ? heldBy(w, items) : membersOf(w, items);
    const isLive = !w.closed && live?.id === w.id;
    const open = !folded.has(w.id);
    const sum = denseSummary(mem, now);
    const marks = hourMarks(w.start, w.end);
    const canDrop = !isRest(w) && !w.closed;
    return (
      <li key={w.id} data-window-id={w.id} className={`window-row dense-row${isLive ? " live" : ""}${w.closed ? " closed" : ""}${isRest(w) ? " rest" : ""}${dragOver === w.id ? " over" : ""}`} data-testid="dense-window" data-title={w.title}
        onDragOver={(ev) => { if (canDrop) { ev.preventDefault(); setDragOver(w.id); } }} onDragLeave={() => setDragOver(null)}
        onDrop={(ev) => { ev.preventDefault(); setDragOver(null); const id = ev.dataTransfer.getData("text/plain"); if (id && canDrop) { const it = items.find((x) => x.id === id); act(assignToWindow(windows, items, id, w.id), `${short(it?.text ?? "Plan", 40)} moved to ${w.title}.`); } }}>
        <span className="dense-gutter" aria-hidden="true">{(open ? marks : marks.slice(0, 1)).map((h) => <span key={h}>{h}</span>)}</span>
        <div className="dense-card" style={{ borderLeftColor: w.reward ? "var(--success)" : isRest(w) ? "var(--muted)" : categoryOf(w.category).color }}>
          <button type="button" className="dense-head" data-testid="dense-head" aria-expanded={open} onClick={() => setFolded((x) => { const n = new Set(x); if (open) n.add(w.id); else n.delete(w.id); return n; })}>
            <span className="dense-title">{isLive && <span className="badge window-now">NOW</span>} {w.title}</span>
            <span className="small muted dense-when">{time(w.start)}–{time(w.end)}</span>
            <span className="small muted dense-sum" data-testid="dense-sum">{sum.line}</span>
            <span className="dense-pills">{!isRest(w) && <span className="pill p-time" data-testid="dense-dur">{fmtEh(windowMinutes(w))}</span>}
              {(() => { const t = sumCosts(mem); return t.count ? <span className="pill p-cost" data-testid="dense-cost">{usdC(t.total).replace(/\.00$/, "")}</span> : null; })()}</span>
            <span className="dense-chev" aria-hidden="true">{open ? "▾" : "▸"}</span>
          </button>
          {open && <ul className="dense-chips" aria-label={`Plans in ${w.title}`}>
            {windowOrder(mem).map((i) => {
              const k = timeKindOf(i, w).kind, l = planLedger(i, w, now, hour.minor), st = statusOf(i), on = isClockedIn(i);
              return (
                <li key={i.id} className={`dense-chip k-${k}${st === "done" ? " done" : ""}${on ? " running" : ""}${sel?.includes(i.id) ? " picked" : ""}${kfocus === i.id ? " kfocus" : ""}`} data-testid="dense-chip" data-plan-id={i.id}
                  draggable={!w.closed} onDragStart={(ev) => { ev.dataTransfer.setData("text/plain", i.id); ev.dataTransfer.effectAllowed = "move"; }}>
                  {sel !== null
                    ? <input type="checkbox" className="row-select" data-testid="row-select" checked={sel.includes(i.id)} onChange={() => pick(i.id)} aria-label={`Select ${i.text}`} />
                    : <button type="button" className="dense-done" data-testid="dense-done" disabled={!!w.closed} aria-pressed={st === "done"} onClick={() => toggle(i.id)} aria-label={`${i.text} ${st === "done" ? "is done: open it again" : "done"}`}>✓</button>}
                  <button type="button" className="dense-text" onClick={() => (sel !== null ? pick(i.id) : setSheet({ id: i.id }))}>
                    <span className="ptext">{i.text}</span>
                    <span className="dense-tags" title={ledgerChip(l, usdC)}><span className={`pill p-kind k-${k}`}>{l.kind === "recovery" ? "Recovery" : `${TIME_KIND_SHORT(k)} ${l.mult.toFixed(1)}×`}</span>
                      {l.moneyMinor > 0 && <span className="pill p-cost">{usdC(l.moneyMinor).replace(/\.00$/, "")}</span>}
                      {(i.start || l.actualMin || l.plannedMin) ? <span className="small muted">{i.start ? `${i.start}${i.time ? `–${i.time}` : ""}` : fmtEh(l.actualMin || l.plannedMin)}</span> : null}</span>
                  </button>
                  {!w.closed && st !== "done" && date === today && (on
                    ? <button type="button" className="dense-clock" data-testid="dense-stop" onClick={() => doStopHere(i.id)} aria-label={`Stop ${i.text}: not complete`}>⏸</button>
                    : <button type="button" className="dense-clock" data-testid="dense-start" onClick={() => doPlanIn(i.id)} aria-label={`Clock in to ${i.text}`}>▶</button>)}
                </li>);
            })}
            {canDrop && <li className="dense-drop small muted" aria-hidden="true">Drag plan here</li>}
          </ul>}
        </div>
      </li>);
  };
  const windowRow = (w: TimeWindow) => {
    const isLive = !w.closed && live?.id === w.id, mins = minutesBetween(now, w.end);
          const mem = w.closed ? heldBy(w, items) : membersOf(w, items);
          const done = mem.filter((i) => statusOf(i) === "done").length;
          const s = w.closed ? w.closed.score : windowScore(w, items);
          // Design A: the window you are in shows its plans; the others are one line each until opened.
          // A window with a plan running is always open, so you can clock out where you clocked in (slice 49).
          // Plans set to run outside the window are always shown, each marked (slice 60).
          const wl = isRest(w) ? { minutes: 0, outside: [] as PlanItem[] } : windowLoad(w, mem, now);
          const outsideIds = new Set(wl.outside.map((i) => i.id));
          // Slice 61: any window's plans can be hidden; a closed window starts folded.
          const openByDefault = !w.closed && (isLive || !liveTarget || outsideIds.size > 0);
          // A running plan opens its window, but the owner can still hide the rest: the running plan stays in view (fix 2026-12-17).
          const running = w.closed ? [] : mem.filter(isClockedIn);
          const showPlans = w.closed ? openClosed.has(w.id) : expanded.has(w.id) || ((openByDefault || running.length > 0) && !collapsed.has(w.id));
          const shownPlans = showPlans ? mem : running;
          const flip = (x: Set<string>, on: boolean) => { const n = new Set(x); if (on) n.add(w.id); else n.delete(w.id); return n; };
          const togglePlans = () => {
            if (w.closed) { setOpenClosed((x) => flip(x, !showPlans)); return; }
            setExpanded((x) => flip(x, !showPlans)); setCollapsed((x) => flip(x, showPlans));
          };
          const multi = isRest(w) ? [] : multitaskWith(w, windows, items);
          const wp = !isRest(w) && mem.length ? windowPace(w, items, now) : null;
          return (
            <li key={w.id} data-window-id={w.id} className={`window-row${isLive ? " live" : ""}${w.closed ? " closed" : ""}${isRest(w) ? " rest" : ""}${dragOver === w.id || pdrag?.win === w.id ? " over" : ""}`} data-testid="window-row" data-title={w.title}
              onDragOver={(ev) => { if (!isRest(w) && !w.closed) { ev.preventDefault(); setDragOver(w.id); } }} onDragLeave={() => setDragOver(null)}
              onDrop={(ev) => { ev.preventDefault(); setDragOver(null); const id = ev.dataTransfer.getData("text/plain"); if (id) place(id, w.id); }}>
              <span className="window-time">{time(w.start)}</span>
              <div className={`window-card${w.reward ? " reward" : ""}${!w.reward && windowRelations(w, windows, now).some((r) => r.kind === "overlap") ? " overlap" : !w.reward && windowRelations(w, windows, now).some((r) => r.kind === "inside" || r.kind === "holds") ? " inside" : ""}`} style={{ borderLeftColor: w.reward ? "var(--success)" : isRest(w) ? "var(--muted)" : categoryOf(w.category).color }}>
                {dayPays.filter((p) => homeOf.get(p.id) === w.id).map(payCard)}
                {(() => { const h = headStart(w, items, windows, now); return h?.worked ? <div className="headstart-band" data-testid="headstart-band" title={`${fmtMin(h.minutes)} worked before ${w.title} started`}>
                  Head start · {time(h.from)}–{time(h.to)} · for {short(w.title, 30)}</div> : null; })()}
                {nudge?.window.id === w.id && <div className="headstart-band nudge" data-testid="headstart-nudge">
                  {fmtMin(nudge.freeMin)} free before {short(w.title, 30)}. With a head start you finished on time {nudge.record.withHs.onTime} of {nudge.record.withHs.windows} times.</div>}
                {ask?.window.id === w.id && (() => { const pick = ask.plans.find((x) => x.id === askPick) ?? ask.plans[0]!; return (
                  <div className="start-nudge" data-testid="start-nudge" role="group" aria-label="Working on a plan?">
                    <span>Working on {ask.plans.length > 1
                      ? <select aria-label="Which plan" data-testid="start-nudge-plan" value={pick.id} onChange={(e) => setAskPick(e.target.value)}>{ask.plans.map((x) => <option key={x.id} value={x.id}>{short(x.text, 40)}</option>)}</select>
                      : <strong>{short(pick.text, 40)}</strong>}? <span className="small muted">This window started at {time(w.start)} and nothing is timing.</span></span>
                    <span className="controls">
                      <button type="button" className="btn primary" data-testid="start-nudge-at" onClick={() => askStart(pick.id, w.start)}>Started at {time(w.start)}</button>
                      <button type="button" className="btn" data-testid="start-nudge-now" onClick={() => askStart(pick.id, now)}>Just now</button>
                      <button type="button" className="btn ghost" data-testid="start-nudge-no" onClick={() => askNotYet(w.id)}>Not yet</button>
                    </span>
                  </div>); })()}
                <button type="button" className="window-head" onClick={() => (w.reward ? setResting(w.id) : setOpen({ id: w.id }))} aria-label={`${w.title}, ${time(w.start)} to ${time(w.end)}${isLive ? ", now" : ""}. ${w.reward ? "Manage rest" : "Edit window"}`}>
                  {isLive && <span className="badge window-now">NOW · {left(Math.max(0, mins))} left</span>}
                  <span className="window-title">{w.title}</span>
                  <span className="small muted">{time(w.start)}–{time(w.end)} · {hrs(windowMinutes(w))}{isRest(w) ? " · rest" : ` · ${done}/${mem.length} done`}{w.criteria.length ? ` · ${w.criteria.filter((c) => credit(c) >= 1).length}/${w.criteria.length} criteria` : ""}{w.source === "claude" ? " · from Claude" : ""}</span>
                  {w.tz && <span className="small tz-line" data-testid="tz-line"><span aria-hidden="true">🌐 </span>{zoneLine(w.tz, homeZone(), w.start, w.end)}</span>}
                  {wp && <span className="win-line-mini"><Burndown burn={windowBurn(w, items, now)} tone={w.closed ? (s !== null && s >= 0.85 ? "green" : s !== null && s >= 0.5 ? "yellow" : "red") : wp.tone} label="" mini />
                    <span className={`pct ${wp.tone}`} title="Done, weighted by priority">{Math.round((weightedDone(mem) ?? 0) * 100)}%</span></span>}
                  {!isRest(w) && !isLive && (() => { const c = windowClock(w, items); return c.line ? <span className="small win-clock" data-testid="win-clock-row">{c.line}</span> : null; })()}
                  {w.closed && <span className={`window-score ${s === null ? "none" : s >= 0.85 ? "pos" : ""}`} data-testid="window-score">{s === null ? "Closed · no plans" : `Closed · ${pct(s)}`}</span>}
                </button>
                {w.reward ? <span className="rel-labels"><span className={`rel-chip rel-reward${w.reward.status === "earned" ? " earned" : ""}`} data-testid="reward-label">{rewardLabel(w, windows)}</span>
                    <button type="button" className="chip rest-manage" data-testid="rest-manage" aria-label={`Change, postpone, swap or remove ${w.title}`} onClick={() => setResting(w.id)}>Change · postpone · remove</button>
                    {(() => { const cs = planCostSum(w); return <button type="button" className={`chip cost-chip${cs.count ? " has" : ""}`} data-testid="rest-cost" onClick={() => setRestCostsOf(w.id)}
                      aria-label={cs.count ? `Costs for ${w.title}: ${costLabel(cs, usdC)}` : `Add a cost to ${w.title}`}>{cs.count ? `💵 ${costLabel(cs, usdC)}` : "+$ Add a cost"}</button>; })()}
                    {canRateRest(w) && <button type="button" className={`chip rest-status${w.restDone?.status === "over" ? " over" : w.restDone ? " set" : ""}`} data-testid="rest-status"
                      onClick={() => setRestStatusOf(w.id)} aria-label={`Status of ${w.title}: ${restStatusLabel(w, now)}. Change`}>{restStatusLabel(w, now)}</button>}</span>
                  : multi.length ? <span className="rel-labels"><span className="rel-chip rel-multi" data-testid="multitask-label"><span aria-hidden="true">⚡</span> Multitasked with {multi[0]!.other.title.length > 24 ? `${multi[0]!.other.title.slice(0, 23)}…` : multi[0]!.other.title} · {fmtMin(multi[0]!.minutes)} together{multi.length > 1 ? ` · +${multi.length - 1}` : ""}</span></span>
                  : <OverlapLabels w={w} windows={windows} now={now} onCombine={(o) => setCombine({ a: w.id, b: o.id })} />}
                {!isRest(w) && (() => {
                  const load = wl.minutes, cap = windowMinutes(w), over = load > cap || wl.outside.length > 0;
                  const nm = (i: PlanItem) => (i.text.length > 24 ? `${i.text.slice(0, 23)}…` : i.text);
                  const names = wl.outside.length === 0 ? "" : wl.outside.length === 1 ? `${nm(wl.outside[0]!)} runs` : wl.outside.length === 2 ? `${nm(wl.outside[0]!)} and ${nm(wl.outside[1]!)} run`
                    : `${nm(wl.outside[0]!)}, ${nm(wl.outside[1]!)} and ${wl.outside.length - 2} more run`;
                  return (<>
                    {shownPlans.length > 0 && <ul className="win-plans" aria-label={`Plans in ${w.title}`}>
                      {windowOrder(shownPlans).map((i, k, list) => (
                        <li key={i.id} className={`win-plan${statusOf(i) === "done" ? " done" : ""}${pdrag?.id === i.id ? " dragging" : ""}${pdrag?.over === i.id && pdrag.id !== i.id ? ` drop-${pdrag.after ? "after" : "before"}` : ""}${sel?.includes(i.id) ? " picked" : ""}${kfocus === i.id ? " kfocus" : ""}`} data-testid="win-plan" data-plan-id={i.id}>
                          {!w.closed && <span className="plan-grip" data-testid="plan-grip" aria-hidden="true" title="Drag to change the order or to another window"
                            onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); setPdrag({ id: i.id, over: null, after: false }); }}
                            onPointerMove={(e) => { if (pdrag?.id !== i.id) return; const under = document.elementFromPoint(e.clientX, e.clientY);
                              const row = under?.closest<HTMLElement>("[data-plan-id]");
                              if (!row || !list.some((x) => x.id === row.dataset.planId)) {
                                // Slice 151: over another open window: drop it there.
                                const wr = under?.closest<HTMLElement>("li.window-row[data-window-id]"), wid = wr?.dataset.windowId;
                                const tw = wid && wid !== w.id ? windows.find((x) => x.id === wid) : undefined;
                                setPdrag({ id: i.id, over: null, after: false, ...(tw && !tw.closed && !isRest(tw) ? { win: tw.id } : {}) }); return; }
                              const r = row.getBoundingClientRect();
                              setPdrag({ id: i.id, over: row.dataset.planId!, after: e.clientY > r.top + r.height / 2 }); }}
                            onPointerUp={(e) => { e.stopPropagation(); const d = pdrag; setPdrag(null);
                              if (d?.win) { const tw = windows.find((x) => x.id === d.win)!; act(assignToWindow(windows, items, i.id, tw.id), `${short(i.text, 40)} moved to ${tw.title} (${time(tw.start)}–${time(tw.end)}).`); return; }
                              if (!d?.over || d.over === i.id) return;
                              const ids = list.map((x) => x.id), rest = ids.filter((x) => x !== i.id), before = d.after ? rest[rest.indexOf(d.over) + 1] ?? null : d.over;
                              save({ items: reorderPlans(items, ids, i.id, before) }); setMsg(`${short(i.text)} moved. Do now follows this order.`); }}
                            onPointerCancel={() => setPdrag(null)}>⋮⋮</span>}
                          {sel !== null && <input type="checkbox" className="row-select" data-testid="row-select" checked={sel.includes(i.id)} onChange={() => pick(i.id)} aria-label={`Select ${i.text}`} />}
                          <input type="checkbox" checked={statusOf(i) === "done"} onChange={() => toggle(i.id)} aria-label={`${i.text} done`} disabled={!!w.closed} />
                          <button type="button" className="prio-dot" disabled={!!w.closed} onClick={() => { const n = cyclePriority(items, i.id); save({ items: n }); setMsg(`${short(i.text)}: ${PRIORITIES.find((p) => p.id === n.find((x) => x.id === i.id)!.priority)!.label} priority.`); }}
                            aria-label={`Priority of ${short(i.text)}: ${PRIORITIES.find((p) => p.id === (i.priority ?? "medium"))!.label}. Tap to change`} title="Priority: tap to change">
                            <span className="dot" style={{ background: prioColor(i.priority) }} aria-hidden="true" /></button>
                          {renaming?.id === i.id ? <form className="win-plan-main row-rename-form" onSubmit={(e) => { e.preventDefault(); const t = renaming.text.trim();
                              if (t && t !== i.text) act({ items: items.map((x) => (x.id === i.id ? { ...x, text: t.slice(0, 1200) } : x)) }, `Renamed to ${short(t, 40)}.`); setRenaming(null); }}>
                              <input data-testid="row-rename-input" aria-label={`New name for ${i.text}`} value={renaming.text} maxLength={1200} autoFocus onChange={(e) => setRenaming({ id: i.id, text: e.target.value })}
                                onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setRenaming(null); } }} />
                              <button type="submit" className="btn primary win-plan-clock" data-testid="row-rename-save" aria-label="Save the name">✓</button></form>
                          : <button type="button" className="win-plan-main" onClick={() => { if (press.current?.fired) { press.current = null; return; } if (sel !== null) { pick(i.id); return; } setSheet({ id: i.id }); }}
                            onPointerDown={(e) => { if (e.pointerType === "mouse") return; const t = window.setTimeout(() => { press.current = { t: 0, fired: true }; setSel((x) => (x ?? []).includes(i.id) ? x : [...(x ?? []), i.id]); }, 550); press.current = { t, fired: false }; }}
                            onPointerUp={() => { if (press.current && !press.current.fired) { clearTimeout(press.current.t); press.current = null; } }}
                            onPointerMove={(e) => { if (press.current && !press.current.fired && (Math.abs(e.movementX) > 4 || Math.abs(e.movementY) > 4)) { clearTimeout(press.current.t); press.current = null; } }}
                            onPointerCancel={() => { if (press.current && !press.current.fired) { clearTimeout(press.current.t); press.current = null; } }}
                            onContextMenu={(e) => { if (press.current?.fired) e.preventDefault(); }}>
                            <span className="pbody"><span className="ptext">{i.text}</span>
                            <span className="small muted pmeta">{[
                              i.clock ? (() => {
                                const ss = planSessions(i), o = i.clock.out ?? (isClockedIn(i) ? undefined : i.doneAt);
                                if (ss.length > 1) return `${isClockedIn(i) ? `● in ${clockTime(i.clock.in, w.date)} · ` : ""}${ss.length} sessions · ${fmtMin(workedMin(i, now))} worked`;
                                return `${isClockedIn(i) ? "● in " : "worked "}${clockTime(i.clock.in, w.date)}${o ? `–${clockTime(o, i.clock.in.slice(0, 10) !== o.slice(0, 10) ? "" : w.date)} · ${fmtMin(Math.max(0, minutesBetween(i.clock.in, o)))}` : ""}`; })() : "",
                              i.start ? `${i.start}${i.time ? `–${i.time}` : ""}` : i.time ? `by ${i.time}` : "",
                              (i.carried ?? 0) > 0 ? `rolled ${i.carried}×` : "", badge(i)].filter(Boolean).join(" · ")}</span>
                            {(() => { const a = aheadBy(i, w); return a.kind ? <span className="small plan-early" data-testid="plan-early">✓ {fmtMin(a.minutes)} {a.kind}</span>
                              : a.late > 0 ? <span className="small plan-late" data-testid="plan-late">Finished {fmtMin(a.late)} late, at {doneAtOf(i)}</span> : null; })()}
                            {!isClockedIn(i) && statusOf(i) !== "done" && (() => { const st = lastStop(i);
                              return st ? <span className="small plan-stopped" data-testid="stop-note-line">⏸ {stopLine(st, today) || `Stopped ${clockTime(i.clock!.out!, w.date)}`}</span>
                                : needsStopNote(i) ? <span className="small plan-stopped remind" data-testid="stop-remind">⏸ Stopped {clockTime(i.clock!.out!, w.date)}, not complete · add a note 📝</span> : null; })()}
                            {!outsideIds.has(i.id) && statusOf(i) !== "done" && !w.closed && startsEarly(i, w) && <span className="small plan-headstart" data-testid="plan-headstart">Planned to start early, {i.start} ({fmtMin(minutesBetween(`${w.date}T${i.start}`, w.start))} head start)</span>}
                            {outsideIds.has(i.id) && <span className="small plan-outside" data-testid="plan-outside">⚠ {i.start}{i.time ? `–${i.time}` : ""} is outside {time(w.start)}–{time(w.end)}: tap to change</span>}
                            {(() => { const l = planLedger(i, w, now, hour.minor); const t = ledgerChip(l, usdC); return t ? <span className={`small plan-ledger k-${l.kind}`} data-testid="plan-ledger" title={l.guessed ? "Kind of time guessed: tap to set it" : "Money · time · kind of time"}>{t}</span> : null; })()}</span>
                          </button>}
                          <span className="win-plan-acts">
                          {(() => { const cs = planCostSum(i); return <button type="button" className={`btn ghost win-plan-clock cost-chip${cs.count ? " has" : ""}`} data-testid="row-cost" onClick={() => setCostsOf(i.id)}
                            aria-label={cs.count ? `Costs for ${i.text}: ${costLabel(cs, usdC)}` : `Add a cost to ${i.text}`} title={cs.count ? "Costs" : "Add a cost"}>{cs.count ? usdC(cs.total).replace(/\.00$/, "") : "+$"}</button>; })()}
                          {(i.actions?.length ?? 0) > 0 && <button type="button" className="btn ghost win-plan-clock actions-chip" data-testid="row-actions" onClick={() => setActionsOf({ kind: "plan", id: i.id })}
                            aria-label={`${i.storeRun ? "Store run" : "Action items"} for ${i.text}: ${actionCount(i.actions).open} of ${actionCount(i.actions).total} ${i.storeRun ? "to buy" : "open"}`} title={i.storeRun ? "Store run" : "Action items"}>{i.storeRun ? "🛒" : "📝"} {actionCount(i.actions).open}</button>}
                          {!w.closed && statusOf(i) !== "done" && date === today && (isClockedIn(i)
                            ? <>
                              <button type="button" className="btn ghost win-plan-clock" data-testid="row-stop" onClick={() => doStopHere(i.id)} aria-label={`Stop ${i.text}: not complete`} title="Stop: not complete">⏸</button>
                              <button type="button" className="btn primary win-plan-clock" data-testid="row-complete" onClick={() => doPlanOut(i.id)} aria-label={`Complete ${i.text}`} title="Complete">✓</button></>
                            : <button type="button" className="btn ghost win-plan-clock" data-testid="row-clock-in" onClick={() => doPlanIn(i.id)} aria-label={`Clock in to ${i.text}`} title={i.clock?.out ? "Resume" : "Start"}>▶</button>)}
                          {!w.closed && statusOf(i) !== "done" && date > today && !isClockedIn(i) && <button type="button" className="btn ghost win-plan-clock" data-testid="row-start-now"
                            onClick={() => setStartNowFor(i.id)} aria-label={`Start ${i.text} now: it moves to today`} title="Start now: moves it to today">▶</button>}
                          {!w.closed && statusOf(i) !== "done" && date < today && !isClockedIn(i) && <button type="button" className="btn ghost win-plan-clock" data-testid="row-add-time"
                            onClick={() => setAddTimeFor(i.id)} aria-label={`Add time worked on ${i.text}`} title="Add time: when you started and ended">⏱</button>}
                          {!w.closed && statusOf(i) !== "done" && !isClockedIn(i) && i.clock?.out && <button type="button" className={`btn ${needsStopNote(i) ? "primary" : "ghost"} win-plan-clock`} data-testid="row-note"
                            onClick={() => setStopFor(i.id)} aria-label={`${needsStopNote(i) ? "Add" : "Edit"} the stop note for ${i.text}`} title={needsStopNote(i) ? "Add a note" : "Edit the note"}>📝</button>}
                          {!w.closed && statusOf(i) !== "done" && <button type="button" className="btn ghost win-plan-move" onClick={() => setMoving(i.id)} aria-label={`Move ${i.text}`} title="Move to another day or time">⇢</button>}
                          {!w.closed && <span className="row-more-wrap">
                            <button type="button" className="btn ghost win-plan-clock" data-testid="row-more" aria-expanded={moreOf === i.id} onClick={() => { setMoreOf(moreOf === i.id ? null : i.id); setMoreRepeat(i.repeat ?? "weekly"); }} aria-label={`More for ${i.text}`} title="More">⋯</button>
                            {moreOf === i.id && <span className="row-more-menu" role="menu" data-testid="row-more-menu">
                              <button type="button" role="menuitem" className="btn ghost" data-testid="row-rename" onClick={() => { setMoreOf(null); setRenaming({ id: i.id, text: i.text }); }}>✎ Rename</button>
                              <button type="button" role="menuitem" className="btn ghost" data-testid="row-select-one" onClick={() => { setMoreOf(null); setSel((x) => (x ?? []).includes(i.id) ? x : [...(x ?? []), i.id]); }}>☑ Select</button>
                              {canSplit(i, now) && <button type="button" role="menuitem" className="btn ghost" data-testid="row-split" onClick={() => { setMoreOf(null); const r = splitRemaining(windows, items, i.id, now, uid()); if (r) act(r, r.text); }}>✂ Split remaining time</button>}
                              <span className="row-repeat"><select aria-label={`Repeat ${i.text}`} data-testid="row-repeat-every" value={moreRepeat} onChange={(e) => setMoreRepeat(e.target.value as Repeat)}>
                                {REPEATS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select>
                                <button type="button" role="menuitem" className="btn ghost" data-testid="row-repeat" onClick={() => { setMoreOf(null); act({ items: makeRecurring(items, i.id, moreRepeat) }, `${short(i.text, 40)} repeats ${REPEATS.find((r) => r.id === moreRepeat)!.label.toLowerCase()}.`); }}>↻ Make it repeat</button></span>
                            </span>}</span>}
                          </span>
                        </li>))}
                    </ul>}
                    {w.closed && mem.length > 0 && <div className="win-foot">
                      <button type="button" className="chip" data-testid="closed-plans-toggle" aria-expanded={showPlans} onClick={togglePlans}>{showPlans ? "Hide plans" : `Show ${mem.length} plan${mem.length === 1 ? "" : "s"}`}</button>
                      <span className="small muted win-load">{done} of {mem.length} done</span>
                      {(() => { const t = sumCosts(mem); return t.count ? <button type="button" className="chip cost-chip has" data-testid="win-costs" onClick={() => setWinCostsOf(w.id)} aria-label={`Costs in ${w.title}: ${costLabel(t, usdC)}`}>💵 {costLabel(t, usdC)}</button> : null; })()}
                    </div>}
                    {!w.closed && <div className="win-foot">
                      {mem.length > running.length && <button type="button" className="chip" data-testid="plans-toggle" aria-expanded={showPlans} onClick={togglePlans}>{showPlans ? "Hide plans" : running.length ? `Show all ${mem.length} plans` : `Show ${mem.length} plan${mem.length === 1 ? "" : "s"}`}</button>}
                      <span className={`small win-load${over ? " over" : ""}`} data-testid="win-load">{load ? `${formatMin(load)} of ${formatMin(cap)} planned${load > cap ? " · over" : ""}${wl.outside.length ? ` · ${names} outside the window` : ""}` : "Nothing planned yet"}</span>
                      {(() => { const ls = mem.map((i) => planLedger(i, w, now, hour.minor)); const eff = ls.reduce((a, l) => a + l.effMin, 0), worked = ls.reduce((a, l) => a + l.actualMin, 0);
                        return worked ? <span className="small win-ledger" data-testid="win-ledger">{fmtEh(worked)} worked · {(eff / 60).toFixed(1)} focus h{hour.minor !== null ? ` · ${usdC(Math.round((eff / 60) * hour.minor)).replace(/\.00$/, "")} of time` : ""}</span> : null; })()}
                      <button type="button" className="chip" onClick={() => { setAddTo(w.id); setAddFor(null); focusComposer(); }} aria-label={`Add a plan to ${w.title}`}>+ Plan</button>
                      <button type="button" className="chip actions-chip" data-testid="win-actions" onClick={() => setActionsOf({ kind: "window", id: w.id })} aria-label={`Action items for ${w.title}`}>{actionsLabel(w.actions, !!w.storeRun)}</button>
                      {(() => { const t = sumCosts(mem); return t.count ? <button type="button" className="chip cost-chip has" data-testid="win-costs" onClick={() => setWinCostsOf(w.id)} aria-label={`Costs in ${w.title}: ${costLabel(t, usdC)}`}>💵 {costLabel(t, usdC)}</button> : null; })()}
                    </div>}
                  </>);
                })()}
              </div>
            </li>);
  };
  return (
    <div className="windows" data-testid="view-windows">
      {ws.cloud?.key && <ClaudeProposals cloudKey={ws.cloud.key} onApprove={(p) => {
        const plan = parsePlan(JSON.stringify({ windows: p.windows }));
        const r = applyPlan(windows, items, plan, routine.alerts, uid, nowISO());
        const added: PlanItem[] = p.plans.map((x) => ({ id: uid(), kind: "task", text: x.text, ...(x.due ? { due: x.due } : {}), ...(x.priority ? { priority: x.priority } : {}), status: "committed", createdAt: nowISO() }));
        save({ windows: r.windows, items: [...r.items, ...added] });
        if (r.days[0]) setDate(r.days[0]);
        return { days: r.days.length, plans: added.length };
      }} />}
      <Crumbs date={date} now={now} items={items} routine={routine} current={liveTarget?.title} level={level} onLevel={(l) => goLevel(l)} />
      {!level && glanceOn && <GlanceRow g={glance!} pay={todayPay ? { amountMinor: todayPay.amountMinor, card: cardName(todayPay.cardId) } : undefined}
        onPay={() => document.querySelector('[data-testid="pay-card"]')?.scrollIntoView({ behavior: "smooth", block: "center" })} onDetails={() => setGlanceSheet("details")} onOne={() => setGlanceSheet("one")}
        onNext={(id) => { const el = id ? document.querySelector(`[data-window-id="${id}"]`) : document.querySelector('[data-testid="windows-day"]'); el?.scrollIntoView({ behavior: "smooth", block: "center" }); }} />}
      {!level && glanceOn && schSt && <SchengenLine st={schSt} unknown={!schengenKnown(schPresence, ws.borderCounts, today)} onOpen={() => setSchOpen(true)} />}
      {!level && glanceOn && schSt?.onToday && <Modal open={schOpen} onClose={() => setSchOpen(false)} title="Schengen" className="sheet-dlg sch-sheet">
        <SchengenCard ws={ws} presence={schPresence} today={today} st={schSt} /></Modal>}
      {!level && glanceOn && schSt?.inside && <StayAsk ws={ws} presence={schPresence} today={today} />}
      {!level && glanceOn && <Modal open={glanceSheet === "one"} onClose={() => setGlanceSheet(null)} title="1% today" className="sheet-dlg glance-sheet"><div data-testid="glance-one-sheet">
        <GoalStrip ws={ws} today={today} live={!!liveTarget} onNow={(g, min) => {
        // Slice 124: what is left of today's 1% starts now, in the window that is running or in a new one.
        setGlanceSheet(null);
        const r = goalNowPlan(g, windows, items, routine, liveTarget ?? null, now, min, uid, nowISO());
        const c = planClockIn(r.items, r.windows, r.planId, now);
        save({ items: c.items, windows: c.windows }); setFixOffer(r.planId);
        const w = c.windows.find((x) => x.id === r.windowId)!;
        setGoalUndo({ text: r.made
          ? `${short(g.name, 40)}: a ${fmtMin(min)} window started at ${time(now)}, until ${time(w.end)}. ✓ when you stop: every minute counts.`
          : `${short(g.name, 40)}: ${fmtMin(min)} started in ${short(w.title, 30)}. ✓ when you stop: every minute counts.`, planId: r.planId, windowId: r.made ? r.windowId : null, back: `${short(g.name, 40)} is not started: your day is back as it was.` });
      }} onPlan={(g, min) => {
        // Slice 124: the next free slot: room left in a window, else a gap between windows, today or else tomorrow.
        setGlanceSheet(null);
        const r = planGoalNext(g, windows, items, routine, now, min, uid, nowISO());
        if (!r) { setGoalUndo(null); setMsg(`No free slot of ${fmtMin(min)} is left today or tomorrow. Add a window, or put it in one yourself.`); return; }
        save({ windows: r.windows, items: r.items });
        setGoalUndo({ text: r.message, planId: r.planId, windowId: r.slot.windowId ? null : r.windowId, back: `${short(g.name, 40)} is not planned: your day is back as it was.` });
      }} />
      </div></Modal>}
      {!level && !glanceOn && <GoalStrip ws={ws} today={today} live={!!liveTarget} onNow={(g, min) => {
        // Slice 124: what is left of today's 1% starts now, in the window that is running or in a new one.
        setGlanceSheet(null);
        const r = goalNowPlan(g, windows, items, routine, liveTarget ?? null, now, min, uid, nowISO());
        const c = planClockIn(r.items, r.windows, r.planId, now);
        save({ items: c.items, windows: c.windows }); setFixOffer(r.planId);
        const w = c.windows.find((x) => x.id === r.windowId)!;
        setGoalUndo({ text: r.made
          ? `${short(g.name, 40)}: a ${fmtMin(min)} window started at ${time(now)}, until ${time(w.end)}. ✓ when you stop: every minute counts.`
          : `${short(g.name, 40)}: ${fmtMin(min)} started in ${short(w.title, 30)}. ✓ when you stop: every minute counts.`, planId: r.planId, windowId: r.made ? r.windowId : null, back: `${short(g.name, 40)} is not started: your day is back as it was.` });
      }} onPlan={(g, min) => {
        // Slice 124: the next free slot: room left in a window, else a gap between windows, today or else tomorrow.
        setGlanceSheet(null);
        const r = planGoalNext(g, windows, items, routine, now, min, uid, nowISO());
        if (!r) { setGoalUndo(null); setMsg(`No free slot of ${fmtMin(min)} is left today or tomorrow. Add a window, or put it in one yourself.`); return; }
        save({ windows: r.windows, items: r.items });
        setGoalUndo({ text: r.message, planId: r.planId, windowId: r.slot.windowId ? null : r.windowId, back: `${short(g.name, 40)} is not planned: your day is back as it was.` });
      }} />}
      {!level && goalUndo && items.some((i) => i.id === goalUndo.planId && statusOf(i) !== "done") && <div className="callout combine-undo goal-undo" role="status" data-testid="goal-undo">
        <span>{goalUndo.text}</span>
        <button type="button" className="btn" data-testid="goal-undo-btn" onClick={() => { save(undoGoalPlan(windows, items, goalUndo.planId, goalUndo.windowId)); setMsg(goalUndo.back); setGoalUndo(null); }}>Undo</button>
      </div>}
      {level && level !== "day" && <LevelView key={level} level={level} date={date} today={today} now={now} ws={ws} note={msg ?? undefined}
        onNav={(d) => { setDate(d); setMsg(null); }} onLevel={(l, d) => goLevel(l === "day" ? null : l, d)} onDay={(d) => goLevel(null, d)}
        onOpenSpan={(id) => (windows.find((x) => x.id === id)?.level === "span" ? setPage(id) : setSpan({ id }))} onNewWindow={(d) => setNewWin({ date: d, atMonth: level !== "year" })} onOpenPlan={(id) => setSheet({ id })}
        onAddPlan={(p) => { setAddTo(null); setAddFor({ due: p.to, label: p.label }); focusComposer(); }} />}
      {!level && <>
      <div className="controls windows-day">
        <button type="button" className="btn" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>‹</button>
        <strong data-testid="windows-date">{date === today ? "Today · " : ""}{new Date(`${date}T12:00`).toLocaleDateString("en-US", { weekday: "short" })} {prettyDate(date, date.slice(0, 4) !== today.slice(0, 4))}</strong>
        <button type="button" className="btn" aria-label="Next day" onClick={() => setDate(addDays(date, 1))}>›</button>
        {date !== today && <button type="button" className="chip" onClick={() => setDate(today)}>Today</button>}
        <button type="button" className="btn ghost" data-testid="windows-settings-open" aria-label="Windows settings" onClick={() => setSettings(true)} style={{ marginLeft: "auto" }}><Icon.settings /></button>
      </div>
      {/* Slice 131: a card payment with no open window that day (or overdue) is on top of the day; Paid and Move date say what they did. */}
      {payUndo && <div className="callout combine-undo" role="status" data-testid="pay-undo">
        <span>{payUndo.text}</span>
        <button type="button" className="btn" onClick={() => { dispatch({ type: "patch", patch: { cardPayments: payUndo.cardPayments, transactions: payUndo.transactions } }); setPayUndo(null); setMsg("Undone: the card payment is back as it was."); }}>Undo</button>
      </div>}
      {dayPays.some((p) => !homeOf.get(p.id)) && <div className="pay-today" data-testid="pay-today">{dayPays.filter((p) => !homeOf.get(p.id)).map(payCard)}</div>}
      {/* Slice 95: the day at a glance: time and money, with the daily spending limit. Slice 125: on today, in the glance row's sheet. */}
      {glanceOn ? <Modal open={glanceSheet === "details"} onClose={() => setGlanceSheet(null)} title="Today at a glance" className="sheet-dlg glance-sheet">
        <DaySummary items={withWindowCosts(items, windows, ws.dayCosts)} windows={windows} budget={ws.dayBudget} date={date} today={today} book={book}
        onBudget={(b, note) => { dispatch({ type: "patch", patch: { dayBudget: b } }); setMsg(note); }}
        dayCosts={ws.dayCosts} onDayCosts={(next, note) => { dispatch({ type: "patch", patch: { dayCosts: next } }); setMsg(note); }}
        onRepeat={(o) => { const r = repeatRule({ ...o, id: `rule-${crypto.randomUUID().slice(0, 8)}`, accountId: ws.accounts.find((a) => a.kind === "checking")?.id ?? "chk" }); if (r) dispatch({ type: "patch", patch: { rules: [...ws.rules, r] } }); }} />
      </Modal> : <>
      <DaySummary items={withWindowCosts(items, windows, ws.dayCosts)} windows={windows} budget={ws.dayBudget} date={date} today={today} book={book}
        onBudget={(b, note) => { dispatch({ type: "patch", patch: { dayBudget: b } }); setMsg(note); }}
        dayCosts={ws.dayCosts} onDayCosts={(next, note) => { dispatch({ type: "patch", patch: { dayCosts: next } }); setMsg(note); }}
        onRepeat={(o) => { const r = repeatRule({ ...o, id: `rule-${crypto.randomUUID().slice(0, 8)}`, accountId: ws.accounts.find((a) => a.kind === "checking")?.id ?? "chk" }); if (r) dispatch({ type: "patch", patch: { rules: [...ws.rules, r] } }); }} />
      <div className="ahead-actions">
        <button type="button" className="btn primary ahead-open" data-testid="plan-ahead-open" onClick={() => setAhead(true)}><Icon.calendar /> Plan ahead</button>
        <button type="button" className="btn email-open" data-testid="email-windows-open" onClick={() => setEmailFor({})}>✉ Email windows</button>
      </div>
      </>}
      {/* Slice 64: windows over several days that cover this day, at the top of the day. */}
      {spansOn(windows, date).length > 0 && <div className="span-banners" data-testid="span-banners">
        {spansOn(windows, date).map((w) => <SpanBanner key={w.id} w={w} date={date} items={items} onOpen={() => setPage(w.id)} />)}
      </div>}

      {date === today && <TimeBar ws={ws} today={today} now={now} onOpen={() => setTcOpen(true)} />}
      {tcOpen && <TimeDashboard ws={ws} today={today} now={now} onClose={() => setTcOpen(false)} onOpenPlan={(id) => { setTcOpen(false); setSheet({ id }); }} />}
      <section className="card win-dash" data-testid="windows-dashboard" aria-label="Windows dashboard"
        onPointerDown={(e) => { swipe.current = { x: e.clientX, y: e.clientY }; }}
        onPointerUp={(e) => { const st = swipe.current; swipe.current = null; if (!st) return; const dx = e.clientX - st.x, dy = e.clientY - st.y;
          if (Math.abs(dx) > 70 && Math.abs(dy) < 50) transition(() => setDate(addDays(date, dx < 0 ? 1 : -1))); }}>
        {cardW && layout !== "timeline" && (() => {
          const w = cardW, ld = windowLoad(w, cardMem, now), total = windowMinutes(w);
          const rows = cardMem.map((i) => { const l = planLedger(i, w, now, hour.minor); return { item: i, kind: l.kind, mult: l.mult, costMinor: l.moneyMinor, clockedIn: isClockedIn(i), paused: !isClockedIn(i) && !!i.clock?.out && statusOf(i) !== "done", minutes: i.durationMin ?? 0 }; });
          const isLiveCard = date === today && live?.id === w.id;
          return <PlanCard w={w} rows={rows} totalMin={total} plannedMin={ld.minutes} donePct={Math.round((weightedDone(cardMem) ?? 0) * 100)} live={isLiveCard}
            leftLabel={left(Math.max(0, minutesBetween(now, w.end)))} dateLabel={new Date(`${w.date}T12:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
            selecting={sel !== null} selected={sel ?? []} money={(m) => usdC(m)}
            onPick={pick} onSelectMode={() => setSel(sel === null ? [] : null)}
            onRename={(id, t) => act({ items: items.map((x) => (x.id === id ? { ...x, text: t.slice(0, 1200) } : x)) }, `Renamed to ${short(t, 40)}.`)}
            onCost={(id) => setCostsOf(id)} onStart={(id) => (date === today ? doPlanIn(id) : setStartNowFor(id))} onPause={(id) => doStopHere(id)}
            onComplete={(id) => { const it = items.find((x) => x.id === id); if (!it) return; if (isClockedIn(it)) doPlanOut(id); else toggle(id); }}
            onReschedule={(id) => setMoving(id)} onMore={(id) => setSheet({ id })} onOpen={() => setOpen({ id: w.id })}
            onAdd={() => { setAddTo(w.id); focusComposer(); }}
            onReorder={(id, before) => { save({ items: reorderPlans(items, cardMem.map((x) => x.id), id, before) }); setMsg("Order changed. Do now follows this order."); }}
            aside={sel !== null ? <BulkPanel selected={sel.map((id) => items.find((i) => i.id === id)).filter((i): i is PlanItem => !!i)} windows={windows} today={today}
        onRemove={(id) => setSel(sel.filter((x) => x !== id))} onClear={() => setSel([])}
        onApply={(c: BulkChange) => { const r = bulkApply(windows, items, sel, c, localStamp(new Date()), uid); act(r, r.text); }}
        onComplete={() => { const r = bulkApply(windows, items, sel, { status: "done" }, localStamp(new Date()), uid); act(r, r.text); setSel([]); }}
        onDelete={() => { const r = bulkDelete(windows, items, sel); act(r, r.text); setSel([]); }} /> : undefined} />;
        })()}
        {live && date === today ? (() => {
          const focus = windowOrder(liveMembers.filter((i) => statusOf(i) !== "done"));
          const cur = focus[0], after = focus[1];
          const pace = windowPace(live, items, now), lc = windowClock(live, items), wrap = liveLeft <= 15;
          return (
          <div className={`win-hero focus${isRest(live) ? " rest" : ""}`} data-testid="win-live">
            <div className="focus-top">
              <button type="button" className="win-hero-open" onClick={() => setOpen({ id: live.id })} aria-label={`Open ${live.title}`}>
                <strong className="win-hero-title">{live.title}</strong>
                <span className="small muted">{time(live.start)}–{time(live.end)} · {zone()}{isRest(live) ? " · rest, not scored" : ""}</span>
                <span className="badge window-now" data-testid="window-now">NOW · {left(Math.max(0, liveLeft))} left</span>
              </button>
              {!isRest(live) && <PacePill tone={pace.tone} label={pace.label} testid="win-pace" />}
            </div>
            {!isRest(live) && <Burndown burn={windowBurn(live, items, now)} tone={pace.tone} label={`${live.title}: ${pace.sentence}`} startLabel={time(lineStart(live))} endLabel={time(live.end)} testid="win-burn" />}
            {!isRest(live) && <p className="focus-sentence" data-testid="win-sentence">{pace.sentence}</p>}
            {!isRest(live) && lc.line && <p className="small win-clock" data-testid="win-clock">{lc.line}</p>}
            {!isRest(live) && wrap && <div className="clock-row wrapup" data-testid="wrapup"><span className="small"><b>{left(Math.max(0, liveLeft))} left.</b> Wrap up or extend.</span>
              <span className="controls"><button type="button" className="btn" data-testid="extend-15" onClick={() => doExtend(live.id, 15)}>+15 min</button><button type="button" className="btn" onClick={() => doExtend(live.id, 30)}>+30 min</button></span></div>}
            {!isRest(live) && (() => {
              const showedItem = showed ? items.find((x) => x.id === showed) : undefined;
              if (showedItem) return <ShowedUpCard item={showedItem} today={today} onKeep={() => { setShowed(null); setMsg(`Keep going: still clocked in to ${showedItem.text}.`); }} onStop={() => doStopHere(showedItem.id)} />;
              const ringing = liveMembers.find((x) => isClockedIn(x) && x.habit?.ringAt);
              if (ringing) return <RingCard key={ringing.habit!.ringAt} item={ringing} windowLabel={`${live.title} · ${time(live.start)}–${time(live.end)}`} onEnd={() => ringEnd(ringing.id)} onSkip={() => save({ items: stopRing(items, ringing.id) })} />;
              const up = cur && !isClockedIn(cur) && canUnlock(cur, today) ? cur : undefined;
              return up ? <UnlockCard item={up} onUp={() => { save({ items: levelUp(items, up.id, today) }); setMsg(`${short(up.text)}: Level ${levelOf(up) + 1} · ${LEVEL_NAMES[levelOf(up)]} from now.`); }} onStay={() => save({ items: stayAtLevel(items, up.id, today) })} /> : null;
            })()}
            {!isRest(live) && cur && !showed && !liveMembers.some((x) => isClockedIn(x) && x.habit?.ringAt) && (
              <div className="win-focus" data-testid="win-focus">
                <span className="small muted">Do now{cur.repeat ? ` · ↻ Level ${levelOf(cur)} · ${LEVEL_NAMES[levelOf(cur) - 1]}` : ""}</span>
                <strong className="ptext">{cur.text}</strong>
                {(() => { const open = (cur.actions ?? []).filter((x) => !x.done);
                  return <div className="focus-actions" data-testid="focus-actions">
                    {open.length > 0 && <ul className="small">{open.slice(0, 5).map((x) => <li key={x.id}>{x.text}</li>)}</ul>}
                    <button type="button" className="chip" data-testid="focus-actions-open" onClick={() => setActionsOf({ kind: "plan", id: cur.id })}>
                      {cur.actions?.length ? `📝 ${open.length > 5 ? `All ${open.length} open` : `${open.length} of ${cur.actions.length} open`} · add` : "📝 Add action items"}</button>
                  </div>; })()}
                {missedYesterday(cur, today) && <span className="never-miss" data-testid="never-miss"><b>Never miss twice.</b> Yesterday slipped. Just 2 minutes today{cur.habit?.starter ? `: ${cur.habit.starter}` : ""}.</span>}
                {hasStarter(cur) && <span className="starter-line" data-testid="starter-line">2-minute start: <b>{cur.habit!.starter}</b> <button type="button" className="chip" onClick={() => setStarterFor({ id: cur.id, editing: true })} aria-label={`Edit the 2-minute start of ${cur.text}`}>edit</button></span>}
                {!hasStarter(cur) && !isClockedIn(cur) && <button type="button" className="chip starter-add" data-testid="starter-add" onClick={() => setStarterFor({ id: cur.id, editing: true })}>+ 2-min start</button>}
                <span className="small muted">{cur.time ? `until ${cur.time}` : cur.durationMin ? formatMin(cur.durationMin) : ""}{after ? ` · then ${short(after.text, 40)}` : ""}</span>
                {isClockedIn(cur) && <span className="small clock-on" data-testid="plan-clocked">● Clocked in {cur.clock!.in.slice(11, 16)} · {fmtMin(Math.max(0, minutesBetween(cur.clock!.in, now.slice(0, 16))))}
                  {" "}<button type="button" className="chip" data-testid="plan-fix-start" onClick={() => setFixStart(cur.id)} aria-label={`Fix when ${cur.text} started`}>✎ Started earlier?</button></span>}
                <span className="controls">
                  {isClockedIn(cur)
                    ? <>
                      <button type="button" className="btn" data-testid="plan-stop" onClick={() => doStopHere(cur.id)} aria-label={`Stop ${cur.text}: not complete`}>⏸ Stop</button>
                      <button type="button" className="btn primary" data-testid="plan-complete" onClick={() => doPlanOut(cur.id)} aria-label={`Complete ${cur.text}`}>✓ Complete</button></>
                    : <button type="button" className="btn primary" data-testid="plan-clock-in" onClick={() => doPlanIn(cur.id)} aria-label={`Clock in to ${cur.text}`}>{hasStarter(cur) && ringFor(cur) > 0 ? `▶ Start · ${ringFor(cur)}-min start` : cur.clock?.out ? "▶ Resume" : "▶ Start"}</button>}
                  {!isClockedIn(cur) && <button type="button" className="btn" onClick={() => toggle(cur.id)} aria-label={`Mark ${cur.text} done`}>Done</button>}
                  <button type="button" className="btn" onClick={() => setMoving(cur.id)} aria-label={`Move ${cur.text}`}>Move…</button>
                </span>
              </div>)}
            {!isRest(live) && !cur && <span className="small muted">{liveMembers.length ? "Everything in this window is done." : "Nothing in this window yet: type a plan in the bar below."}</span>}
          </div>); })() : (() => {
          const soon = date === today ? visible.filter((w) => !isRest(w) && !w.closed && w.start > now).sort((a, b) => a.start.localeCompare(b.start))[0] : undefined;
          return (
          <div className="win-hero idle">
            <strong className="win-hero-title">{date === today ? "No window running" : prettyDate(date, true)}</strong>
            <span className="small muted">{soon ? `${soon.title} starts at ${time(soon.start)}.` : date === today ? `Start a window from ${time(now)} (${zone()} time), or tap an empty slot below to set one for later. You clock in to each plan inside it.` : "Tap an empty slot below to set a window for that day."}</span>
          </div>); })()}
        {(() => {
          // Running now (slice 49): every plan you are clocked in to, in every window, each with its own clock out.
          const run = date === today ? runningNow(items, windows) : [];
          if (!run.some((r) => r.window?.id !== liveTarget?.id || !liveTarget)) return null;
          const ringing = run.find((r) => r.window?.id !== liveTarget?.id && r.item.habit?.ringAt);
          return (
            <div className="win-running" data-testid="running-now" aria-label="Running now">
              <strong className="small">Running now · {run.length} plan{run.length === 1 ? "" : "s"}</strong>
              {(() => { const sh = showed && !liveTarget ? run.find((r) => r.item.id === showed) : undefined;
                return sh ? <ShowedUpCard item={sh.item} today={today} onKeep={() => { setShowed(null); setMsg(`Keep going: still clocked in to ${short(sh.item.text)}.`); }} onStop={() => doStopHere(sh.item.id)} /> : null; })()}
              {ringing && <RingCard key={ringing.item.habit!.ringAt} item={ringing.item} windowLabel={ringing.window ? `${ringing.window.title} · ${time(ringing.window.start)}–${time(ringing.window.end)}` : "No window"}
                onEnd={() => ringEnd(ringing.item.id)} onSkip={() => save({ items: stopRing(items, ringing.item.id) })} />}
              <ul className="win-running-list">
                {run.map(({ item: i, window: w }) => (
                  <li key={i.id} data-testid="running-item" data-plan-id={i.id}>
                    <button type="button" className="win-plan-main" onClick={() => setSheet({ id: i.id })}>
                      <span className="pbody"><span className="ptext">{i.text}</span>
                      <span className="small muted pmeta">{w ? short(w.title, 40) : "No window"} · since {i.clock!.in.slice(11, 16)} · {fmtMin(Math.max(0, minutesBetween(i.clock!.in, now.slice(0, 16))))}</span></span>
                    </button>
                    <span className="win-plan-acts">
                      <button type="button" className="btn ghost win-plan-clock" data-testid="running-stop" onClick={() => doStopHere(i.id)} aria-label={`Stop ${i.text}: not complete`} title="Stop: not complete">⏸</button>
                      <button type="button" className="btn primary win-plan-clock" data-testid="running-complete" onClick={() => doPlanOut(i.id)} aria-label={`Complete ${i.text}`} title="Complete">✓</button>
                    </span>
                  </li>))}
              </ul>
            </div>);
        })()}
        {dayIsOver
          ? <DayEnd l={book} items={items} date={date} today={today} unfinished={items.filter((i) => !i.dropped && i.kind !== "north" && statusOf(i) !== "done" && (i.due === date || day.some((w) => !isRest(w) && !w.level && i.windowId === w.id)))} onTomorrow={() => setDate(addDays(today, 1))} />
          : date === today && <Wallet l={book} windows={windows} now={now} onOffer={() => book.offer && setRewardFor(book.offer.windowId)}
            onDecline={() => { if (book.offer) { save({ windows: declineOffer(windows, book.offer.windowId, now) }); setMsg("No offer in this window, then. There's always the next one."); } }} onSpend={() => setSpending(true)} />}
        {date === today && <div className="controls">
          <button type="button" className="btn primary" data-testid="start-window" onClick={() => setStartOpen({ rest: false })}>Start a window</button>
          <button type="button" className="btn" data-testid="start-rest" onClick={() => setStartOpen({ rest: true })}>Rest until…</button>
        </div>}
        <p className="win-story small" data-testid="win-story">
          <b data-testid="dash-done">{todayDone.filter((i) => statusOf(i) === "done").length}/{todayDone.length}</b> plans done in <b data-testid="dash-windows">{day.filter((w) => !isRest(w)).length}</b> window{day.filter((w) => !isRest(w)).length === 1 ? "" : "s"}
          {" · "}<b data-testid="dash-earned">{hrs(money.earnedMin)}</b> of {hrs(money.plannedMin)} earned{won > 0 && <> · <b data-testid="dash-won">{fmtMin(won)}</b> won</>}{shows > 0 && <> · <b data-testid="dash-showups">{shows}</b> show-up{shows === 1 ? "" : "s"}</>}{rolled ? <> · <b data-testid="dash-rolled">{rolled}</b> rolled over</> : <span hidden data-testid="dash-rolled">0</span>}
        </p>
      </section>
      {undo && <div className="callout combine-undo" role="status" data-testid="combine-undo">
        <span>{undo.text}</span>
        <button type="button" className="btn" data-testid="combine-undo-btn" onClick={() => { save({ windows: undo.windows, items: undo.items }); setUndo(null); setMsg("Both windows are back as they were."); }}>Undo</button>
      </div>}

      {composer}
      {addWin && !addWin.level && !addWin.closed && !isRest(addWin) && addWin.date >= today && <GoalsForWindow goals={ws.goals ?? []} items={items} window={addWin} today={today} now={now} onAdd={doAddGoal} />}
      <div className="controls qa-summary">
        <span className="muted" data-testid="plan-day-summary-full">{summary.text}</span>
        {dayPlans.length > 0 && <button type="button" className="btn ghost" onClick={() => setResched("day")}>Move plans to other days…</button>}
        <span className="seg layout-seg" role="group" aria-label="Layout">
          <button type="button" className={`chip${layout === "cards" ? " on" : ""}`} aria-pressed={layout === "cards"} data-testid="layout-cards" onClick={() => setLayout("cards")}>Cards</button>
          <button type="button" className={`chip${layout === "timeline" ? " on" : ""}`} aria-pressed={layout === "timeline"} data-testid="layout-timeline" onClick={() => setLayout("timeline")}>Timeline</button></span>
        {dayPlans.length > 0 && <button type="button" className={`btn ${sel !== null ? "primary" : "ghost"}`} data-testid="bulk-toggle" aria-pressed={sel !== null}
          onClick={() => setSel(sel === null ? [] : null)} title="Select plans to change many at once (or hold a plan)">{sel !== null ? "Done selecting" : "☑ Select plans"}</button>}
      </div>
      {sel !== null && (!cardW || layout === "timeline") && <BulkPanel selected={sel.map((id) => items.find((i) => i.id === id)).filter((i): i is PlanItem => !!i)} windows={windows} today={today}
        onRemove={(id) => setSel(sel.filter((x) => x !== id))} onClear={() => setSel([])}
        onApply={(c: BulkChange) => { const r = bulkApply(windows, items, sel, c, localStamp(new Date()), uid); act(r, r.text); }}
        onComplete={() => { const r = bulkApply(windows, items, sel, { status: "done" }, localStamp(new Date()), uid); act(r, r.text); setSel([]); }}
        onDelete={() => { const r = bulkDelete(windows, items, sel); act(r, r.text); setSel([]); }} />}
      {carry.length > 0 && (
        <div className="plan-carry-banner" role="status" data-testid="plan-carry-banner">
          <span><strong>{carry.length}</strong> unfinished plan{carry.length === 1 ? "" : "s"} from earlier days</span>
          <button type="button" className="btn primary" onClick={() => setResched("carry")}>Decide where they go</button>
        </div>)}

      {ended.length > 0 && (
        <section className="card callout warn" data-testid="windows-ended">
          <strong>{ended.length} window{ended.length === 1 ? "" : "s"} ended without a close-out</strong>
          <p className="small" data-testid="ended-when">{ended[0]!.title} · {windowWhen(ended[0]!)}</p>
          <div className="controls">
            <button type="button" className="btn primary" onClick={() => setClosing(ended[0]!.id)}>Close out {ended[0]!.title}</button>
            <button type="button" className="btn" data-testid="ended-show" onClick={() => showWindow(ended[0]!)}>Show window</button>
          </div>
        </section>)}

      <div className="win-main">
      <div className={`win-day${layout === "timeline" ? " tl" : ""}`}>
      <ol className={`windows-list${layout === "timeline" ? " dense" : ""}`} aria-label="Windows and empty slots" data-testid="windows-day">
        {earlier > 0 && <li className="slot-more"><button type="button" className="btn ghost" data-testid={showEarlier ? "hide-earlier" : "show-earlier"} aria-expanded={showEarlier}
          onClick={() => setShowEarlier(!showEarlier)}>{showEarlier ? "Hide" : "Show"} {earlier} earlier free slot{earlier === 1 ? "" : "s"}</button></li>}
        {entries.filter((e) => showEarlier || !(e.kind === "slot" && isPastSlot(e.slot))).map((e) => {
          if (e.kind === "slot") {
            const sl = e.slot, nowIn = sl.start <= now && now < sl.end, key = `slot-${sl.start}`;
            return (
              <li key={key} className={`window-row slot${dragOver === key ? " over" : ""}`} data-testid="window-slot"
                onDragOver={(ev) => { if (!sl.rest) { ev.preventDefault(); setDragOver(key); } }} onDragLeave={() => setDragOver(null)}
                onDrop={(ev) => { ev.preventDefault(); setDragOver(null); const id = ev.dataTransfer.getData("text/plain"); if (id) fillSlot(sl, id); }}>
                <span className="window-time">{time(sl.start)}</span>
                <button type="button" className="window-card empty" onClick={() => fillSlot(sl)} aria-label={`Set a window ${time(sl.start)} to ${time(sl.end)}`}>
                  {nowIn && <span className="badge window-now">NOW</span>}
                  <span className="window-title">{sl.rest ? `${sl.blockName} · rest` : "Free"}</span>
                  <span className="small muted">{time(sl.start)}–{time(sl.end)}{sl.rest ? "" : ` · ${sl.blockName}`}</span>
                  <span className="slot-plus" aria-hidden="true">+</span>
                </button>
              </li>);
          }
          return layout === "timeline" ? denseRow(e.w) : windowRow(e.w);
        })}
      </ol>
      {layout === "timeline" && (() => { const used = kindsUsed(day.filter((w) => !w.closed && !isRest(w)).flatMap((w) => membersOf(w, items).map((item) => ({ item, window: w }))));
        return <div className="tl-foot" data-testid="tl-foot">
          <p className="small muted">Drag plans between blocks · drop on any free slot</p>
          {used.length > 0 && <ul className="dense-legend" aria-label="Kinds of time" data-testid="dense-legend">{used.map((k) => <li key={k.kind} className={`k-${k.kind}`}><span className="sw" aria-hidden="true" />{k.label} {k.count}</li>)}</ul>}
          <div className="tl-adds">
            <button type="button" className="btn" data-testid="tl-add-plan" onClick={() => { if (live) setAddTo(live.id); focusComposer(); }}>＋ Plan</button>
            <button type="button" className="btn" data-testid="tl-add-break" onClick={() => setStartOpen({ rest: true })}>＋ Break</button>
            <button type="button" className="btn" data-testid="tl-add-focus" onClick={() => setStartOpen({ rest: false })}>＋ Focus session</button>
          </div>
        </div>; })()}
      {closedDay.length > 0 && <section className="win-closed" data-testid="windows-closed" aria-label="Closed windows">
        <button type="button" className="win-closed-head" aria-expanded={showClosed} data-testid="closed-toggle" onClick={() => setShowClosed((x) => !x)}>
          <span><strong>Closed</strong> <span className="small muted">· {closedDay.length} window{closedDay.length === 1 ? "" : "s"}{(() => { const sc = closedDay.map((w) => w.closed!.score).filter((x): x is number => x !== null); return sc.length ? ` · avg ${pct(sc.reduce((a, b) => a + b, 0) / sc.length)}${sc.length < closedDay.length ? ` (${sc.length} scored)` : ""}` : ""; })()}</span></span>
          <span className="small muted">{showClosed ? "Hide" : "Show"}</span>
        </button>
        {showClosed && <ol className="windows-list closed-list">{closedDay.map((w) => windowRow(w))}</ol>}
      </section>}
      </div>

      {layout === "timeline" && date === today && (() => { const r = items.find((i) => isClockedIn(i)); return <TimePanel ws={ws} today={today} now={now} running={r ? { id: r.id, text: r.text } : null}
        onComplete={(id) => doPlanOut(id)} onPause={(id) => doStopHere(id)} onHistory={() => setTcOpen(true)} />; })()}
      {tray.length > 0 && <section className="card win-tray" data-testid="windows-tray" aria-labelledby="tray-h">
        <h3 id="tray-h">No window yet <span className="small muted">· {tray.length}</span></h3>
        <p className="small muted">{date === today && nextAuto && routine.autoPlace !== false && tray.some((i) => i.due === today) ? `Today's go into a window at ${time(nextAuto.at <= now ? now : nextAuto.at)} by themselves. ` : ""}Drag one onto a window or slot, or tap it.</p>
        {tray.length === 0 ? <p className="small muted">Nothing waiting. Plans you add without a window show here.</p> : (
          <ul className="tray-list">
            {tray.map((i) => (
              <li key={i.id}>
                <button type="button" className="tray-item" draggable data-testid="tray-item" data-id={i.id}
                  onDragStart={(ev) => { ev.dataTransfer.setData("text/plain", i.id); ev.dataTransfer.effectAllowed = "move"; }}
                  onClick={() => setPlacing(i.id)}>
                  <span className="grip" aria-hidden="true">⋮⋮</span><span className="pbody"><span className="ptext">{i.text}</span>
                  <span className="small muted pmeta">{i.due && i.due < date ? `from ${prettyDate(i.due)}` : !i.due ? "no date" : i.time ? `by ${i.time}` : ""}{(i.carried ?? 0) > 0 ? ` · rolled ${i.carried}×` : ""}{badge(i) ? ` · ${badge(i)}` : ""}</span></span>
                </button>
              </li>))}
          </ul>)}
      </section>}
      </div>

      {glanceOn && <div className="ahead-actions ahead-below">
        <button type="button" className="btn primary ahead-open" data-testid="plan-ahead-open" onClick={() => setAhead(true)}><Icon.calendar /> Plan ahead</button>
        <button type="button" className="btn email-open" data-testid="email-windows-open" onClick={() => setEmailFor({})}>✉ Email windows</button>
      </div>}
      <div className="controls" style={{ marginTop: 8 }}>
        {day.length > 0 && <button type="button" className="btn ghost" data-testid="windows-to-calendar" onClick={async () => {
          const t = [...day.map((w) => windowTarget(w, items)), ...day.map((w) => clockTarget(w, routine.clockRemind !== false))].filter((x): x is AlertTarget => !!x);
          setMsg(await shareCalendar(t, `north-windows-${date}`));
        }}>Alerts to Calendar</button>}
      </div>
      </>}
      {level && composer}
      {fit && (
        <div className="callout warn fit" role="status" data-testid="fit-warning">
          <span>{fit.text}</span>
          <span className="controls">
            <button type="button" className="btn" onClick={() => setFit(null)}>Keep it</button>
            <button type="button" className="btn primary" onClick={() => { const c = giveChoices(routine, windows, fit.itemId, items, now).find((x) => x.kind === "next");
              if (c) { save(giveTo(routine, windows, items, fit.itemId, c, now, uid(), nowISO())); setMsg(`Moved to ${c.label.replace(/^Next · /, "")}.`); } else setGiving(fit.itemId); setFit(null); }}>Next window</button>
            <button type="button" className="btn ghost" onClick={() => { setMoving(fit.itemId); setFit(null); }}>Another day…</button>
          </span>
        </div>)}
      {msg && !level && <p className="small muted" role="status" data-testid="windows-msg">{msg}</p>}
      {toast && <div className="undo-toast" role="status" data-testid="undo-toast"><span>{toast.text}</span>
        <button type="button" className="btn" data-testid="undo-btn" onClick={() => { save({ windows: toast.windows, items: toast.items }); setToast(null); }}>Undo</button>
        <button type="button" className="bulk-x" aria-label="Close" onClick={() => setToast(null)}>×</button></div>}
      {msg && !level && fixOffer && items.some((x) => x.id === fixOffer && isClockedIn(x)) && <p className="fix-start-row">
        <button type="button" className="chip" data-testid="fix-start" onClick={() => setFixStart(fixOffer)}>Started earlier? Fix the start</button></p>}
      {!level && (() => {
        // Slice 91: opening Windows notices a window or plan from today on that names a city in another time zone.
        const home = homeZone();
        const ws1 = windows.filter((w) => !w.closed && !w.reward && !isRest(w) && w.end.slice(0, 10) >= today).sort((a, b) => a.start.localeCompare(b.start))
          .map((w) => ({ w, z: suggestZone(w, [w.labelAuto ? "" : w.title, w.where, ...membersOf(w, items).filter((i) => !i.tz).map((i) => i.text)], home, w.start) })).find((x) => x.z);
        const ps1 = ws1 ? undefined : items.filter((i) => !i.windowId && !i.dropped && statusOf(i) !== "done" && i.kind !== "north" && (i.due ?? today) >= today)
          .map((i) => ({ i, z: suggestZone(i, [i.text], home, i.remindAt ?? `${i.due ?? today}T${i.start ?? "12:00"}`) })).find((x) => x.z);
        const hit = ws1 ?? ps1;
        if (!hit?.z) return null;
        const name = ws1 ? ws1.w.title : ps1!.i.text;
        return (
          <div className="card callout tz-offer" role="status" data-testid="tz-notice">
            <span><strong>{hit.z.text}</strong> “{name.length > 40 ? `${name.slice(0, 39)}…` : name}” names {hit.z.city}. Use {hit.z.city} time for this {ws1 ? "window" : "plan"}? Its times will be read as {hit.z.city} time.</span>
            <span className="controls">
              <button type="button" className="btn primary" onClick={() => {
                const z = { city: hit.z!.city, zone: hit.z!.zone };
                if (ws1) save({ windows: windows.map((w) => (w.id === ws1.w.id ? windowInZone(w, z) : w)) });
                else save({ items: items.map((i) => (i.id === ps1!.i.id ? planInZone(i, z) : i)) });
                setMsg(`${short(name)} now runs on ${z.city} time.`);
              }}>Use {hit.z.city} time</button>
              <button type="button" className="btn" onClick={() => {
                const no = (x: { tzNo?: string[] }) => ({ tzNo: [...(x.tzNo ?? []), hit.z!.city] });
                if (ws1) save({ windows: windows.map((w) => (w.id === ws1.w.id ? { ...w, ...no(w) } : w)) });
                else save({ items: items.map((i) => (i.id === ps1!.i.id ? { ...i, ...no(i) } : i)) });
              }}>Keep my time</button>
              {ws1 && <button type="button" className="btn ghost" onClick={() => setOpen({ id: ws1.w.id })}>Review</button>}
            </span>
          </div>);
      })()}

      {!level && <>
      <div className="plan-focus" role="tablist" aria-label="Windows sections" style={{ marginTop: 14 }}>
        <button type="button" role="tab" className="chip" aria-selected={tab === "did"} aria-pressed={tab === "did"} onClick={() => setTab("did")}>How I did</button>
        <button type="button" role="tab" className="chip" aria-selected={tab === "style"} aria-pressed={tab === "style"} onClick={() => setTab("style")}>Style &amp; what-if</button>
        <button type="button" role="tab" className="chip" aria-selected={tab === "claude"} aria-pressed={tab === "claude"} onClick={() => setTab("claude")}>Plan with Claude</button>
      </div>
      <div role="tabpanel" aria-label={tab === "did" ? "How I did" : tab === "style" ? "Style & what-if" : "Plan with Claude"}>
      {tab === "did" && <Analysis ws={ws} today={today} now={now} note={giveNote} onGive={(itemId) => { setGiveNote(null); setGiving(itemId); }} onDrop={(itemId) => save({ items: items.map((i) => (i.id === itemId ? { ...i, dropped: true, windowId: undefined, log: [...(i.log ?? []), { at: nowISO(), windowId: i.windowId ?? "", outcome: "dropped" as const }] } : i)) })} />}
      {tab === "style" && <StyleWhatIf routine={routine} onStyle={(s) => save({ routine: { ...routine, style: s } })} />}
      {tab === "claude" && <ClaudeRoundTrip ws={ws} routine={routine} today={today} onApply={(plan) => { const r = applyPlan(windows, items, plan, routine.alerts, uid, nowISO()); save({ windows: r.windows, items: r.items }); setDate(r.days[0] ?? date); return r.days; }} />}
      </div>
      </>}

      {ahead && <PlanAhead windows={windows} items={items} routine={routine} today={today} onClose={() => setAhead(false)}
        onCalendar={() => { setAhead(false); setNewWin({ date: today }); }}
        onSlot={(sl) => { fillSlot(sl); }} onOpenWindow={(id) => { if (windows.find((x) => x.id === id)?.level === "span") { setAhead(false); setPage(id); } else setOpen({ id }); }}
        onAdd={(text, d) => {
          const r = addAhead(windows, items, text, d, uid(), nowISO());
          if (!r) return null;
          save({ windows: r.windows, items: r.items });
          return r.window ? `Added to ${r.window.title} (${time(r.window.start)}–${time(r.window.end)}).` : r.due ? `Added to ${aheadDate(r.due, today)}. Put it in a window when you are ready.` : "Added to Later.";
        }} />}
      {openW && <WindowSheet onEmail={open?.isNew ? undefined : () => { const id = openW.id; setOpen(null); setEmailFor({ windowId: id }); }} w={openW} windows={windows} onCombine={(o) => setCombine({ a: openW.id, b: o })} items={items} autoLabel={autoName(openW, windows)} isNew={!!open?.isNew} live={live?.id === openW.id} now={now}
        onClose={() => setOpen(null)}
        onSave={(next, nextItems) => { save({ windows: windows.map((w) => (w.id === next.id ? next : w)), items: nextItems }); if (next.date !== openW.date) { setMsg(`${next.title} moved to ${new Date(`${next.date}T12:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} with its plans.`); setDate(next.date); } }}
        onMove={(id) => { setOpen(null); setMoving(id); }}
        onDetails={(id) => { setOpen(null); setSheet({ id }); }}
        onDelete={() => { save({ windows: windows.filter((w) => w.id !== openW.id), items: items.map((i) => (i.windowId === openW.id ? { ...i, windowId: undefined } : i)) }); setOpen(null); }}
        onCloseOut={() => { setOpen(null); setClosing(openW.id); }} />}
      {emailFor && <EmailSheet ws={ws} today={today} windowId={emailFor.windowId} onClose={() => setEmailFor(null)}
        onSetup={() => { setEmailFor(null); location.hash = "#/settings"; scrollToWhenReady("email-h"); }} />}
      {quick && (() => { const qw = quick.windowId ? windows.find((x) => x.id === quick.windowId) : undefined; return (
        <QuickUpdate window={qw} planId={quick.planId} windows={windows} items={items} now={localStamp(new Date())}
          onApply={(patch, m) => { save(patch); setMsg(m); }}
          onCloseOut={qw ? () => { setQuick(null); setClosing(qw.id); } : undefined}
          onShow={() => { const h = qw ?? windows.find((x) => x.id === items.find((i) => i.id === quick.planId)?.windowId); setQuick(null); if (h) showWindow(h); }}
          onClose={() => setQuick(null)} />); })()}
      {closeW && <CloseOut w={closeW} items={items} onCancel={() => setClosing(null)} onSave={(input) => {
        const r = closeWindow(windows, items, closeW.id, input, nowISO().slice(0, 16));
        save(r); setClosing(null);
        const sc = r.windows.find((w) => w.id === closeW.id)!.closed!.score;
        setMsg(`${closeW.title} closed${sc === null ? "" : ` · ${pct(sc)}`}.`);
      }} />}
      {combine && (() => { const a = windows.find((w) => w.id === combine.a), b = windows.find((w) => w.id === combine.b);
        return a && b ? <CombineSheet a={a} b={b} items={items} now={now} onClose={() => setCombine(null)} onCombine={() => doCombine(a.id, b.id)}
          onKeep={() => { save({ windows: keepApart(windows, a.id, b.id) }); setCombine(null); setMsg(`Kept apart. ${short(a.title, 30)} and ${short(b.title, 30)} stay labelled, with no more Combine suggestion.`); }} /> : null; })()}
      {rewardFor && book.offer && book.offer.windowId === rewardFor && <RewardSheet minutes={book.offer.minutes} target={book.offer.target} windowTitle={windows.find((w) => w.id === rewardFor)?.title ?? ""}
        onClose={() => setRewardFor(null)} onAccept={(c, cal) => doAccept(rewardFor, c, cal)} />}
      {(() => { const rw = resting ? windows.find((x) => x.id === resting && x.reward) : undefined; if (!rw) return null;
        const at = (x: TimeWindow) => `${time(x.start)}–${time(x.end)}`;
        const run = (f: () => void) => { try { f(); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } };
        return <RestSheet w={rw} windows={windows} bank={ledger(windows, items, rw.date, now).bank} now={now} onClose={() => setResting(null)}
          onSave={(title, start, minutes) => run(() => { const r = changeRest(windows, items, rw.id, now, { title, start, minutes }); save({ windows: r.windows }); setResting(null); setMsg(`${short(r.window.title, 40)} · ${at(r.window)}${r.capped ? ` (the bank had room for ${fmtMin(windowMinutes(r.window))})` : ""}.`); })}
          onPostpone={(by) => run(() => { const r = postponeRest(windows, items, rw.id, now, by); save({ windows: r.windows }); setResting(null); setMsg(`${short(r.window.title, 40)} moved to ${at(r.window)}.`); })}
          onSwap={(o) => run(() => { const ws = swapRests(windows, rw.id, o); save({ windows: ws }); setResting(null); const a = ws.find((x) => x.id === rw.id)!, b = ws.find((x) => x.id === o)!; setMsg(`Swapped: ${short(a.title, 30)} ${at(a)} · ${short(b.title, 30)} ${at(b)}.`); })}
          onRemove={() => run(() => { const r = dropRest(windows, rw.id); save({ windows: r.windows }); setResting(null); setMsg(rw.reward?.fromBank ? `${short(rw.title, 40)} removed. ${fmtMin(r.back)} back in your time bank.` : `${short(rw.title, 40)} removed. Its reward goes to your time bank.`); })} />; })()}
      {spending && <SpendSheet bank={book.bank} now={now} onClose={() => setSpending(false)} onSpend={doSpend} />}
      {startOpen && <StartSheet windows={windows} items={items} count={windows.filter((w) => w.date === today && !isRest(w) && !w.level && w.source !== "routine").length} routine={routine} rest={startOpen.rest} now={now} tray={tray} onClose={() => setStartOpen(null)} onStart={(o, ids) => {
        const w = startWindow(routine, now, o, uid(), nowISO());
        let r = { windows: [...windows, w], items };
        for (const id of ids) r = assignToWindow(r.windows, r.items, id, w.id);
        save(r); setStartOpen(null); setMsg(`${isRest(w) ? "Rest" : "Window"} started: ${time(w.start)}–${time(w.end)}.`);
      }} />}
      {costsOf && (() => { const it = items.find((x) => x.id === costsOf); if (!it) return null;
        const wn = windows.find((x) => x.id === it.windowId);
        return <CostsQuick item={it} sub={wn ? `${wn.title} · ${time(wn.start)}–${time(wn.end)}` : "Plan"} onClose={() => setCostsOf(null)}
          onChange={(next) => save({ items: items.map((x) => (x.id === it.id ? { ...x, costs: next.length ? next : undefined } : x)) })} />; })()}
      {restStatusOf && (() => { const wn = windows.find((x) => x.id === restStatusOf); if (!wn) return null;
        const done = (next: TimeWindow[], note: string) => { save({ windows: next }); setRestStatusOf(null); setMsg(note); };
        return <RestStatusSheet w={wn} bank={ledger(windows, items, wn.date, wn.date < today ? `${wn.date}T23:59` : now).bank - ledger(windows, items, wn.date, wn.date < today ? `${wn.date}T23:59` : now).overdrawn} onClose={() => setRestStatusOf(null)}
          onClear={() => done(setRestStatus(windows, wn.id, null, undefined, now), `${wn.title}: status cleared (taken as planned).`)}
          onSave={(st, mins) => { try { done(setRestStatus(windows, wn.id, st, mins, now), `${wn.title}: ${st === "done" ? "taken as planned" : st === "skipped" ? "skipped, minutes back in the bank" : st === "short" ? `took ${mins} min` : `took ${mins} min`}.`); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } }} />; })()}
      {restCostsOf && (() => { const wn = windows.find((x) => x.id === restCostsOf); if (!wn) return null;
        return <CostsQuick item={{ id: `win-cost:${wn.id}`, kind: "task", text: wn.title, due: wn.start.slice(0, 10), costs: wn.costs, windowId: wn.id, createdAt: wn.createdAt }}
          sub={`${time(wn.start)}–${time(wn.end)}`} note="Costs here count in this day's spending limit, on Timeline and in Money." onClose={() => setRestCostsOf(null)}
          onChange={(next) => save({ windows: windows.map((x) => (x.id === wn.id ? { ...x, costs: next.length ? next : undefined } : x)) })} />; })()}
      {winCostsOf && (() => { const wn = windows.find((x) => x.id === winCostsOf); if (!wn) return null;
        return <WindowCosts title={wn.title} plans={windowPlans(wn, items)} onClose={() => setWinCostsOf(null)} onOpenPlan={(id) => { setWinCostsOf(null); setCostsOf(id); }} />; })()}
      {actionsOf && (() => {
        const it = actionsOf.kind === "plan" ? items.find((x) => x.id === actionsOf.id) : undefined;
        const wn = actionsOf.kind === "window" ? windows.find((x) => x.id === actionsOf.id) : undefined;
        if (!it && !wn) return null;
        // Slice 138: a store run keeps its costs in step with its list (priced items: planned, then spent when bought).
        const keep = (next: ActionItem[], run: boolean) => it ? save({ items: items.map((x) => (x.id === it.id ? withPurchases(x, next, run, nowISO()) : x)) })
          : save({ windows: windows.map((x) => (x.id === wn!.id ? withPurchases(x, next, run, nowISO()) : x)) });
        const owner = (it ?? wn)!;
        return <ActionsQuick title={it ? it.text : wn!.title} sub={it ? "Plan" : `Window · ${time(wn!.start)}–${time(wn!.end)}`} list={owner.actions ?? []} onClose={() => setActionsOf(null)}
          storeRun={!!owner.storeRun} onStoreRun={(on) => keep(owner.actions ?? [], on)} onChange={(next) => keep(next, !!owner.storeRun)}
          receipts={[...items, ...windows].flatMap((o) => o.receipts ?? [])}
          onReceipt={(r) => it ? save({ items: items.map((x) => (x.id === it.id ? withReceipt(x, r, nowISO()) : x)) }) : save({ windows: windows.map((x) => (x.id === wn!.id ? withReceipt(x, r, nowISO()) : x)) })} />;
      })()}
      {placing && <PlaceSheet item={items.find((i) => i.id === placing)!} windows={day.filter((w) => !isRest(w) && !w.closed && w.end > now)} slots={slots.filter((sl) => !sl.rest && sl.end > now && !day.some((w) => w.start < sl.end && sl.start < w.end))}
        onClose={() => setPlacing(null)} onWindow={(wid) => place(placing, wid)} onSlot={(sl) => { fillSlot(sl, placing); setPlacing(null); setMsg("Window set from the slot."); }}
        onNow={() => { const w = startWindow(routine, now, {}, uid(), nowISO()); save(assignToWindow([...windows, w], items, placing, w.id)); setPlacing(null); setMsg(`Window started: ${time(w.start)}–${time(w.end)}.`); }}
        onEdit={() => { setSheet({ id: placing }); setPlacing(null); }}
        onMove={() => { setMoving(placing); setPlacing(null); }}
        onDelete={() => { const id = placing, t = items.find((i) => i.id === id)?.text ?? "Plan"; save({ items: items.map((i) => (i.id === id ? { ...i, dropped: true, windowId: undefined, log: [...(i.log ?? []), { at: nowISO(), windowId: i.windowId ?? "", outcome: "dropped" as const }] } : i)) }); setPlacing(null); setMsg(`${t} deleted.`); }} />}
      {stopFor && (() => { const it = items.find((x) => x.id === stopFor); return it ? <StopNoteSheet key={stopFor} item={it} now={now}
        onSave={(note) => { save({ items: addStopNote(items, it.id, note, now) }); setStopFor(null); setMsg(`Note saved for ${short(it.text)}.`); }}
        onLater={() => { setStopFor(null); setMsg(`${short(it.text)}: tap it later to add a note.`); }} /> : null; })()}
      {fixStart && (() => { const it = items.find((x) => x.id === fixStart); const cur = it && planSessions(it).at(-1); if (!it || !cur) return null;
        return <RealStartSheet key={fixStart} item={it} window={windows.find((w) => w.id === it.windowId)} now={now} onClose={closeFix}
          onSave={(t) => { const bad = doFixSession(it.id, planSessions(it).length - 1, t); if (!bad) closeFix(); return bad; }} />; })()}
      {startNowFor && (() => { const it = items.find((x) => x.id === startNowFor); if (!it) return null;
        const pre = startNowFrom(items, windows, it.id, now);
        const day = (d?: string) => d ? new Date(`${d}T12:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : "a later day";
        return <Modal open onClose={() => setStartNowFor(null)} title="Start now?">
          <p className="small" data-testid="startnow-note">{short(it.text)} is planned for {day(pre.from)}. Starting now moves it to today{pre.window ? `, into ${pre.window.title} (${time(pre.window.start)}–${time(pre.window.end)})` : ", with no window (none is running now)"}, and the clock starts at {time(now)}.</p>
          <span className="controls">
            <button type="button" className="btn primary" data-testid="startnow-go" onClick={() => { const r = startNowFrom(items, windows, it.id, now); save({ items: r.items, windows: r.windows });
              setStartNowFor(null); setDate(today); setMsg(`${short(it.text)} moved to today and clocked in at ${time(now)}${r.window ? ` · in ${r.window.title}` : ""}.`); }}>Move to today and start</button>
            <button type="button" className="btn ghost" onClick={() => setStartNowFor(null)}>Cancel</button>
          </span>
        </Modal>; })()}
      {addTimeFor && (() => { const it = items.find((x) => x.id === addTimeFor); if (!it) return null;
        return <AddTimeSheet key={addTimeFor} item={it} window={windows.find((w) => w.id === it.windowId)} day={date} now={now} onClose={() => setAddTimeFor(null)}
          onSave={(t) => { try { const r = addSession(items, windows, it.id, t, now); save(r); const n = r.items.find((x) => x.id === it.id)!;
            setAddTimeFor(null); setMsg(`${short(it.text)}: ${t.in.slice(11, 16)}–${t.out.slice(11, 16)} added. ${fmtMin(workedMin(n, now))} worked in all.${goalLine(r, it.id)}`); return null; }
            catch (e) { return e instanceof Error ? e.message : "That time can't be used"; } }} />; })()}
      {sheetItem && <PlanSheet key={sheetItem.id} item={sheetItem} isNew={!!sheet?.isNew} today={today} windows={windows} now={now}
        onEditSession={(k, t) => doFixSession(sheetItem.id, k, t)}
        categories={[...new Set(items.map((i) => i.category).filter((c): c is string => !!c))]}
        goals={(ws.goals ?? []).filter((g) => g.effort && !g.effort.closed)}
        north={sheetItem.ref ? northCard(ws, sheetItem.ref, today, schengenLeft) : undefined}
        onClose={() => setSheet(null)}
        onSave={(next) => {
          let r = { windows, items: items.map((i) => (i.id === next.id ? next : i)) };
          if ((next.windowId ?? null) !== (sheetItem.windowId ?? null)) {
            r = assignToWindow(windows, r.items, next.id, next.windowId ?? null);
            r = { ...r, items: r.items.map((i) => (i.id === next.id ? { ...i, due: next.due } : i)) };
          }
          save(r); setSheet(null);
        }}
        onDelete={() => { save({ windows: windows.map((w) => ({ ...w, itemIds: w.itemIds.filter((x) => x !== sheetItem.id) })), items: items.filter((i) => i.id !== sheetItem.id) }); setSheet(null); }}
        onMove={(draft) => { save({ items: items.map((i) => (i.id === draft.id ? { ...draft, windowId: sheetItem.windowId } : i)) }); setSheet(null); setMoving(draft.id); }} />}
      {moving && items.some((i) => i.id === moving) && <MoveSheet item={items.find((i) => i.id === moving)!} today={today} now={now} windows={windows}
        onClose={() => setMoving(null)} onMove={(t) => doMove(moving, t)} />}
      {starterFor && items.some((i) => i.id === starterFor.id) && <StarterSheet item={items.find((i) => i.id === starterFor.id)!} editing={starterFor.editing} onClose={() => setStarterFor(null)}
        onSave={(t) => { const id = starterFor.id, base = setStarter(items, id, t); setStarterFor(null); if (starterFor.editing) { save({ items: base }); setMsg("2-minute start saved."); } else doPlanIn(id, base); }}
        onSkip={() => { const id = starterFor.id; setStarterFor(null); doPlanIn(id, setStarter(items, id, "")); }} />}
      {giving && items.some((i) => i.id === giving) && <GiveSheet item={items.find((i) => i.id === giving)!} choices={giveChoices(routine, windows, giving, items, now)} routine={routine}
        onClose={() => setGiving(null)} onPick={(c, minutes) => {
          const r = giveTo(routine, windows, items, giving, c, now, uid(), nowISO(), minutes);
          save(r);
          const text = items.find((i) => i.id === giving)?.text ?? "Plan";
          const m = r.window ? `${text} is in ${r.window.title}, ${r.window.date === today ? "today" : prettyDate(r.window.date, true)} ${time(r.window.start)}–${time(r.window.end)}${r.created ? " (new window)" : ""}.` : `${text} is on today's list without a window.`;
          if (r.window) { const id = r.window.id; setExpanded((x) => new Set(x).add(id)); }
          setMsg(m); setGiveNote(m); setGiving(null);
        }} />}
      {newWin && <NewWindow windows={windows} today={today} initial={newWin.date} atMonth={newWin.atMonth} onClose={() => setNewWin(null)}
        onSpan={(w) => {
          save({ windows: [...windows, w] }); setNewWin(null); setPage(w.id);
          const t = spanTimes(w), y = w.start.slice(0, 4) !== spanLastDay(w).slice(0, 4), d = (x: string) => new Date(`${x.slice(0, 10)}T12:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(y ? { year: "numeric" } : {}) });
          setMsg(`${w.title} made · ${d(w.start)}${t ? ` ${t.start}` : ""} – ${d(spanLastDay(w))}${t ? ` ${t.end}` : ""}`);
        }}
        onTimed={(r) => {
          const w = windowForSlot(routine, { start: r.start, end: r.end, blockId: "", blockName: "", rest: false }, uid(), nowISO(), r.title || undefined);
          save({ windows: [...windows, w] }); setNewWin(null); goLevel(null, w.date); setOpen({ id: w.id, isNew: true });
        }} />}
      {page && (() => { const pw = windows.find((x) => x.id === page); return pw ? <WindowPage key={pw.id} w={pw} items={items} today={today} now={now}
        onEmail={() => { setPage(null); setEmailFor({ windowId: pw.id }); }}
        onClose={() => setPage(null)} onToggle={toggle}
        onSave={(nw) => save({ windows: windows.map((x) => (x.id === nw.id ? nw : x)) })}
        onAddTask={(text, day) => save({ items: [...items, { id: uid(), kind: "task", text, ...(day ? { due: day } : {}), windowId: pw.id, status: "committed", createdAt: nowISO() }] })}
        onUpdateTask={(id, text, day) => save({ items: items.map((i) => { if (i.id !== id) return i; const { due: _d, ...rest } = i; return { ...rest, text, ...(day ? { due: day } : {}) }; }) })}
        onDeleteTask={(id) => save({ items: items.map((i) => (i.id === id ? { ...i, dropped: true, windowId: undefined, log: [...(i.log ?? []), { at: nowISO(), windowId: i.windowId ?? "", outcome: "dropped" as const }] } : i)) })}
        onUpload={() => setUpload(true)}
        stays={allPresence(ws, { today })}
        stayName={(src) => windows.find((x) => `window:${x.id}` === src)?.title ?? ws.trips.find((t) => t.id === src)?.name ?? "Stay"}
        onDeleteWindow={() => { const at = nowISO(); save({ windows: windows.filter((x) => x.id !== pw.id), items: items.map((i) => (i.windowId === pw.id && !i.dropped ? { ...i, dropped: true, windowId: undefined, log: [...(i.log ?? []), { at, windowId: pw.id, outcome: "dropped" as const }] } : i)) }); setPage(null); setMsg(`${pw.title} deleted.`); }}
        onEdit={() => { setPage(null); setOpen({ id: pw.id }); }} /> : null; })()}
      {upload && <UploadCosts windows={windows} onClose={() => setUpload(false)}
        onSave={(next, added) => { save({ windows: next }); setUpload(false); setMsg(`${added} cost${added === 1 ? "" : "s"} added as spent.`); }} />}
      {span && <SpanSheet key={span.id ?? span.period?.key} w={span.id ? windows.find((w) => w.id === span.id) : undefined} period={span.period} items={items} now={now}
        onClose={() => setSpan(null)} onToggle={toggle}
        onSave={(w, plans) => {
          const added: PlanItem[] = plans.map((x) => ({ id: uid(), kind: "task", text: x.text, due: x.due, windowId: w.id, status: "committed", createdAt: nowISO() }));
          save({ windows: span.id ? windows.map((x) => (x.id === w.id ? w : x)) : [...windows, w], ...(added.length ? { items: [...items, ...added] } : {}) }); setSpan(null);
          if (span.id) setMsg(`${w.title} saved.`);
          else {
            if (w.level === "span") setPage(w.id); const t = spanTimes(w), mine = windowPlans(w, [...items, ...added]).length, y = w.start.slice(0, 4) !== spanLastDay(w).slice(0, 4), d = (s: string) => new Date(`${s.slice(0, 10)}T12:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(y ? { year: "numeric" } : {}) });
            setMsg(`${w.title} made · ${d(w.start)}${t ? ` ${t.start}` : ""} – ${d(spanLastDay(w))}${t ? ` ${t.end}` : ""} · ${mine} plan${mine === 1 ? "" : "s"}`); }
        }}
        onDelete={span.id ? () => { save({ windows: windows.filter((x) => x.id !== span.id), items: items.map((i) => (i.windowId === span.id ? { ...i, windowId: undefined } : i)) }); setSpan(null); } : undefined}
        onAddPlan={(id) => { setAddTo(id); setAddFor(null); setSpan(null); focusComposer(); }} />}
      <Reschedule open={!!resched && reschedItems.length > 0} items={reschedItems} today={today} carry={resched === "carry"}
        title={resched === "carry" ? "Unfinished plans" : `Reschedule ${prettyDate(date, true)}`}
        onClose={() => setResched(null)}
        onApply={(d) => { const next = applyDecisions(items, d, today); if (next !== items) save({ items: next }); setResched(null); }} />
      {settings && <SettingsSheet routine={routine} onClose={() => setSettings(false)} onSave={(r) => { save({ routine: r }); setSettings(false); setMsg("Settings saved."); }} onMustHaves={() => { setSettings(false); setEditRoutine(true); }} />}
      {editRoutine && <RoutineSheet routine={routine} onClose={() => setEditRoutine(false)} onSave={(r) => { save({ routine: r }); setEditRoutine(false); }} />}
    </div>
  );
}

// ---------------------------------------------------------------- one window: edit and live
function WindowSheet({ w, windows, onCombine, items, autoLabel, isNew, live, now, onClose, onSave, onDelete, onCloseOut, onMove, onDetails, onEmail }: {
  /** Slice 84: open Email this window. */
  onEmail?: () => void;
  w: TimeWindow; windows: TimeWindow[]; onCombine: (otherId: string) => void; items: PlanItem[]; autoLabel: string; isNew: boolean; live: boolean; now: string;
  onClose: () => void; onSave: (w: TimeWindow, items: PlanItem[]) => void; onDelete: () => void; onCloseOut: () => void;
  onMove: (itemId: string) => void; onDetails: (itemId: string) => void;
}) {
  // Slice 91: a window kept in a city's time shows and edits that city's clock; it is stored in the device's.
  const [tz, setTz] = useState<ItemZone | undefined>(w.tz);
  const [tzNo, setTzNo] = useState<string[]>(w.tzNo ?? []);
  const wd: TimeWindow = w.tz ? { ...w, start: toCity(w.start, w.tz), end: toCity(w.end, w.tz), date: w.level ? w.date : toCity(w.start, w.tz).slice(0, 10) } : w;
  const [day, setDay] = useState(wd.date);
  // Slice 64: one day, or several days with a last day (a span window that keeps its times).
  const canSpan = !w.closed && !w.reward && (!w.level || w.level === "span");
  const [multi, setMulti] = useState(w.level === "span");
  const [lastDay, setLastDay] = useState(w.level === "span" ? spanLastDay(wd) : addDays(wd.date, 1));
  const [title, setTitle] = useState(w.labelAuto ? "" : w.title);
  const addPlan = useRef<HTMLButtonElement>(null);
  const [start, setStart] = useState(w.level === "span" ? spanTimes(wd)?.start ?? "00:00" : time(wd.start)), [end, setEnd] = useState(w.level === "span" ? spanTimes(wd)?.end ?? "00:00" : time(wd.end));
  const [category, setCategory] = useState<WindowCategory>(w.category);
  const [restW, setRestW] = useState(isRest(w));
  const [criteria, setCriteria] = useState<Criterion[]>(w.criteria);
  const [alerts, setAlerts] = useState<number[]>(w.alerts);
  const [newCrit, setNewCrit] = useState(""), [newTarget, setNewTarget] = useState("");
  const [newPlan, setNewPlan] = useState(""), [newStarter, setNewStarter] = useState("");
  const [localItems, setLocalItems] = useState(items);
  const [confirm, setConfirm] = useState(false);
  // Plans in the window now (they may have rolled on); a closed window shows what it held.
  const [itemIds, setItemIds] = useState(() => (w.closed ? heldBy(w, items) : w.level ? windowPlans(w, items) : membersOf(w, items)).map((i) => i.id));
  const mine = localItems.filter((i) => itemIds.includes(i.id));
  const suggestion = restW ? suggestLabel({ rest: restW, category, start: w.start }, mine) : autoLabel;
  const removed = w.itemIds.filter((id) => !itemIds.includes(id) && items.find((i) => i.id === id)?.windowId === w.id);
  const spanOk = multi && lastDay > day;
  const span = spanOk ? { level: "span" as const, start: `${day}T${start || "00:00"}`, end: end && end !== "00:00" ? `${lastDay}T${end}` : `${addDays(lastDay, 1)}T00:00` } : null;
  const { level: _lv, ...noLevel } = w;
  const at = span ?? stamps(day, start, end);
  const homeAt = tz ? { start: toHome(at.start, tz), end: toHome(at.end, tz) } : at;
  const draft: TimeWindow = { ...(span || w.level !== "span" ? w : noLevel), tz, tzNo: tzNo.length ? tzNo : undefined, title: title.trim() || suggestion, labelAuto: !title.trim(), date: tz && !span ? homeAt.start.slice(0, 10) : day, ...homeAt, category: restW && category !== "sleep" ? "sleep" : !restW && category === "sleep" ? "growth" : category, rest: restW, criteria, alerts, itemIds: [...w.itemIds.filter((id) => !removed.includes(id)), ...itemIds.filter((id) => !w.itemIds.includes(id))] };
  const open = trayFor(localItems, [], w.date).filter((i) => !itemIds.includes(i.id) && (!i.windowId || i.windowId === w.id));
  // Slice 91: a plan's times show in its own city's clock, or its window's.
  const pShow = (i: PlanItem, t?: string) => { const z = i.tz ?? tz; return t && z ? toCity(`${i.due ?? day}T${t}`, z).slice(11, 16) : t ?? ""; };
  const pSave = (i: PlanItem, v: string) => { const z = i.tz ?? tz; return !v ? undefined : z ? toHome(`${i.due ?? day}T${v}`, z).slice(11, 16) : v; };
  const setTimes = (id: string, patch: Partial<PlanItem>) => setLocalItems(localItems.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  // A plan added here keeps planned times it brought along only if they touch the window (slice 60); times set here stay.
  const fitNew = (i: PlanItem) => { const was = items.find((x) => x.id === i.id); return i.windowId !== w.id && was && was.start === i.start && was.time === i.time ? fitTimes(i, draft) : i; };
  // A several-day window's plans keep their own day inside it and their times (slice 64).
  const inSpan = (i: PlanItem) => ({ ...i, windowId: w.id, due: i.due && i.due >= day && i.due <= lastDay ? i.due : day });
  const commit = () => onSave(draft, localItems.map((i) => (itemIds.includes(i.id) ? (span ? inSpan(i) : { ...fitNew(i), windowId: w.id, due: day }) : i.windowId === w.id ? { ...i, windowId: undefined } : i)));
  const started = w.start <= now;
  const target = windowTarget(draft, localItems);
  return (
    <Modal open onClose={() => { commit(); onClose(); }} title={live ? `Now: ${draft.title}` : isNew ? "New window" : draft.title}>
      <div className="grid" style={{ gap: 12 }} data-testid="window-sheet">
        {live && !span && <p className="window-countdown" data-testid="window-countdown"><strong>{left(Math.max(0, minutesBetween(now, draft.end)))}</strong> left · closes {end}{tz ? ` ${tz.city} time` : ""}</p>}
        <label className="field">Label<input data-autofocus value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder={`Leave blank: “${suggestion}”`} data-testid="window-title" /></label>
        {!restW && <ZoneBar what="window" tz={tz} start={draft.start} end={span ? undefined : draft.end}
          suggestion={suggestZone({ tz, tzNo }, [title.trim() || suggestion, w.where, ...mine.map((i) => i.text)], homeZone(), draft.start)}
          onUse={setTz} onNo={(c) => setTzNo([...tzNo, c])} onClear={() => setTz(undefined)} />}
        {canSpan && !restW && <div className="seg-days" role="group" aria-label="How long" data-testid="window-days">
          <button type="button" aria-pressed={!multi} className={!multi ? "on" : ""} onClick={() => setMulti(false)}>One day</button>
          <button type="button" aria-pressed={multi} className={multi ? "on" : ""} onClick={() => { setMulti(true); if (lastDay <= day) setLastDay(addDays(day, 1)); }}>Several days</button>
        </div>}
        {multi && canSpan && !restW ? <>
          <div className="grid g2 span-fields" style={{ gap: 10 }}>
            <label className="field">From<input type="date" value={day} data-testid="window-day" onChange={(e) => { if (!e.target.value) return; setDay(e.target.value); if (lastDay <= e.target.value) setLastDay(addDays(e.target.value, 1)); }} /></label>
            <label className="field">To<input type="date" value={lastDay} min={addDays(day, 1)} data-testid="window-to" onChange={(e) => e.target.value && setLastDay(e.target.value)} /></label>
            <label className="field">Starts<input type="time" value={start} data-testid="window-start" onChange={(e) => setStart(e.target.value)} /></label>
            <label className="field">Ends<input type="time" value={end} data-testid="window-end" onChange={(e) => setEnd(e.target.value)} /></label>
          </div>
          <p className={`small ${spanOk ? "muted" : "over"}`} data-testid="window-span-sum">{spanOk ? `${spanDays(draft)} days · ${spanRange(draft)}` : "Pick a last day after the first one."}</p>
        </> : <div className="grid g3" style={{ gap: 10 }}>
          <label className="field">Day<input type="date" value={day} data-testid="window-day" onChange={(e) => e.target.value && setDay(e.target.value)} disabled={!!w.closed} /></label>
          <label className="field">Starts{tz ? ` (${tz.city})` : ""}<input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label className="field">Ends{tz ? ` (${tz.city})` : ""}<input type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        </div>}
        {!w.reward && !span && (() => {
          // Slice 51: overlaps are named as you type the times; saving is never blocked.
          const other = windowRelations(draft, windows.filter((x) => x.id !== w.id)).find((r) => r.kind !== "near" && canCombine(draft, r.other))?.other;
          return <OverlapNote draft={draft} windows={windows} items={localItems} actions={other && !w.closed && <button type="button" className="btn" data-testid="sheet-combine" onClick={() => { commit(); onClose(); onCombine(other.id); }}>Combine with {other.title.length > 30 ? `${other.title.slice(0, 29)}…` : other.title}</button>} />;
        })()}
        <div className="grid g2" style={{ gap: 10 }}>
          {!restW && <label className="field">Kind<select value={category} onChange={(e) => setCategory(e.target.value as WindowCategory)}>{CATEGORIES.filter((c) => c.id !== "sleep").map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>}
          <label className="check" style={{ alignSelf: "end" }}><input type="checkbox" checked={restW} onChange={(e) => setRestW(e.target.checked)} data-testid="window-rest" /> Rest · inactive, not scored</label>
        </div>

        {!restW && <><fieldset className="window-criteria"><legend className="small muted">Success criteria</legend>
          {criteria.length === 0 && <p className="small muted">What must be true when this window closes? Add one or two.</p>}
          {criteria.map((c) => (
            <div key={c.id} className="criterion" data-testid="criterion">
              {c.target ? (<>
                <span className="grow">{c.text} <strong>{c.count ?? 0} / {c.target}</strong></span>
                <button type="button" className="btn" aria-label={`One less: ${c.text}`} onClick={() => setCriteria(criteria.map((x) => (x.id === c.id ? { ...x, count: Math.max(0, (x.count ?? 0) - 1) } : x)))}>−</button>
                <button type="button" className="btn" aria-label={`One more: ${c.text}`} onClick={() => setCriteria(criteria.map((x) => (x.id === c.id ? { ...x, count: (x.count ?? 0) + 1 } : x)))}>+</button>
              </>) : (
                <label className="check grow"><input type="checkbox" checked={c.outcome === "met"} onChange={(e) => setCriteria(criteria.map((x) => (x.id === c.id ? { ...x, outcome: e.target.checked ? "met" : undefined } : x)))} /> {c.text}</label>)}
              <button type="button" className="btn ghost" aria-label={`Remove ${c.text}`} onClick={() => setCriteria(criteria.filter((x) => x.id !== c.id))}>×</button>
            </div>))}
          <div className="controls">
            <input aria-label="New criterion" value={newCrit} maxLength={120} onChange={(e) => setNewCrit(e.target.value)} placeholder="e.g. Home page layout finished" style={{ flex: "1 1 160px" }} />
            <input aria-label="Target number (optional)" inputMode="numeric" value={newTarget} onChange={(e) => setNewTarget(e.target.value.replace(/\D/g, ""))} placeholder="target #" style={{ width: "6em" }} />
            <button type="button" className="btn" disabled={!newCrit.trim()} onClick={() => { setCriteria([...criteria, { id: uid(), text: newCrit.trim(), ...(Number(newTarget) > 0 ? { target: Number(newTarget), count: 0 } : {}) }]); setNewCrit(""); setNewTarget(""); }}>Add criterion</button>
          </div>
        </fieldset>

        <fieldset className="window-criteria"><legend className="small muted">Plans in this window</legend>
          {mine.map((i) => (
            <div key={i.id} className={`sheet-plan${statusOf(i) === "done" ? " done" : ""}`} data-testid="sheet-plan">
              <div className="sheet-plan-top">
                <label className="check grow"><input type="checkbox" checked={statusOf(i) === "done"} onChange={(e) => setLocalItems(localItems.map((x) => (x.id === i.id ? withStatus(x, e.target.checked ? "done" : "committed", localStamp(new Date())) : x)))} />
                  <span className="sheet-plan-text">{i.text}{(i.carried ?? 0) > 0 ? <span className="small warn-text"> · rolled {i.carried}×</span> : null}{followUpLine(i) ? <span className="small muted"> · {followUpLine(i)}</span> : null}</span></label>
                <button type="button" className="btn ghost sheet-plan-x" aria-label={`Take ${i.text} out of this window`} title="Take out of this window" onClick={() => setItemIds(itemIds.filter((x) => x !== i.id))}>×</button>
              </div>
              <div className="sheet-plan-bottom">
                <span className="item-times">
                  <input type="time" aria-label={`${i.text} planned start`} value={pShow(i, i.start)} onChange={(e) => setTimes(i.id, { start: pSave(i, e.target.value) })} />
                  <span aria-hidden="true">–</span>
                  <input type="time" aria-label={`${i.text} planned finish`} value={pShow(i, i.time)} onChange={(e) => setTimes(i.id, { time: pSave(i, e.target.value) })} />
                </span>
                <span className="sheet-plan-acts">
                  <button type="button" className="btn" aria-label={`Move ${i.text}`} title="Another day or time, follow up" onClick={() => { commit(); onMove(i.id); }}>Move…</button>
                  <button type="button" className="btn ghost" aria-label={`Details of ${i.text}`} title="Details, reminders, repeat" onClick={() => { commit(); onDetails(i.id); }}>⋯</button>
                </span>
              </div>
            </div>))}
          {mine.length > 0 && <p className="small muted">Start and finish are optional. When the window ends, unfinished plans roll on to the next window, or wait here for its close-out.</p>}
          {open.length > 0 && <label className="field">Add a plan from {prettyDate(w.date)}<select value="" onChange={(e) => e.target.value && setItemIds([...itemIds, e.target.value])}>
            <option value="">Choose…</option>{open.filter((i) => !itemIds.includes(i.id)).map((i) => <option key={i.id} value={i.id}>{i.text}</option>)}</select></label>}
          <div className="controls">
            <PlanText aria-label="New plan" value={newPlan} onChange={(e) => setNewPlan(e.target.value)} placeholder="New plan for this window" style={{ flex: "1 1 160px" }} onEnter={() => addPlan.current?.click()} />
            <button type="button" className="btn" ref={addPlan} disabled={!newPlan.trim()} onClick={() => {
              const it: PlanItem = { id: uid(), kind: "task", text: newPlan.trim(), due: w.date, windowId: w.id, ...(newStarter.trim() ? { habit: { starter: newStarter.trim() } } : {}), status: "committed", createdAt: nowISO() };
              // Saved with the window; it is a plan on this day as well.
              setLocalItems([...localItems, it]); setItemIds([...itemIds, it.id]); setNewPlan(""); setNewStarter("");
            }}>Add plan</button>
          </div>
          {newPlan.trim() && <StarterField id="new-starter" text={newPlan} value={newStarter} onChange={setNewStarter} />}
        </fieldset>

        <AlertPicker value={alerts} onChange={setAlerts} target={target} label="Alert me before it closes" testid="window-alerts" /></>}

        <div className="controls import-edit-actions">
          <button type="button" className="btn primary" onClick={() => { commit(); onClose(); }}>Save</button>
          {live && !span && <button type="button" className="btn" onClick={() => setEnd(stampsPlus(w.date, end, 15))}>+15 min</button>}
          {started && !w.closed && !restW && !span && <button type="button" className="btn" data-testid="window-close-now" onClick={() => { commit(); onCloseOut(); }}>Close window now</button>}
          {onEmail && <button type="button" className="btn" data-testid="window-email" onClick={() => { commit(); onEmail(); }}>✉ Email this window</button>}
          {!confirm ? <button type="button" className="btn ghost danger" onClick={() => setConfirm(true)}>Delete window</button>
            : <button type="button" className="btn danger" onClick={onDelete}>Delete “{draft.title}”</button>}
        </div>
        {w.closed && <p className="small muted">Closed {w.closed.at.replace("T", " ")} · score {pct(w.closed.score)}{w.closed.focus ? ` · focus ${w.closed.focus}/5` : ""}{w.closed.note ? ` · “${w.closed.note}”` : ""}</p>}
      </div>
    </Modal>
  );
}
function stampsPlus(date: string, hhmm: string, add: number): string {
  const m = (+hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5) + add) % 1440;
  void date;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

// ---------------------------------------------------------------- close-out
const CARRY: Array<{ id: CarryTo; label: string }> = [{ id: "next", label: "Next window" }, { id: "later", label: "Later today" }, { id: "tomorrow", label: "Tomorrow" }, { id: "drop", label: "Drop" }];
function CloseOut({ w, items, onCancel, onSave }: { w: TimeWindow; items: PlanItem[]; onCancel: () => void; onSave: (input: { criteria: Record<string, { outcome: Outcome; count?: number }>; focus?: number; note?: string; carry: Record<string, CarryTo> }) => void }) {
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>(() => Object.fromEntries(w.criteria.map((c) => [c.id, impliedOutcome(c)])));
  const [focus, setFocus] = useState<number | undefined>(undefined);
  const [note, setNote] = useState("");
  // Only plans still in this window: ones that rolled on are decided where they are now.
  const unfinished = items.filter((i) => w.itemIds.includes(i.id) && statusOf(i) !== "done" && (!i.windowId || i.windowId === w.id) && !i.dropped);
  const done = heldBy(w, items).filter((i) => statusOf(i) === "done");
  const [carry, setCarry] = useState<Record<string, CarryTo>>(() => Object.fromEntries(unfinished.map((i) => [i.id, "next" as CarryTo])));
  const preview = windowScore({ ...w, criteria: w.criteria.map((c) => ({ ...c, outcome: outcomes[c.id] })) }, items);
  return (
    <Modal open onClose={onCancel} title={`Close out: ${w.title}`}>
      <div className="grid" style={{ gap: 12 }} data-testid="closeout">
        <p className="small muted">{prettyDate(w.date)} · {time(w.start)}–{time(w.end)} · score <strong data-testid="closeout-score">{pct(preview)}</strong></p>
        {w.criteria.map((c) => (
          <fieldset key={c.id} className="closeout-crit"><legend>{c.text}{c.target ? ` · ${c.count ?? 0} / ${c.target}` : ""}</legend>
            <div className="seg3" role="radiogroup" aria-label={c.text}>
              {(["met", "partly", "missed"] as Outcome[]).map((o) => (
                <label key={o} className={`seg-opt ${o}${outcomes[c.id] === o ? " on" : ""}`}><input type="radio" name={`o-${c.id}`} checked={outcomes[c.id] === o} onChange={() => setOutcomes({ ...outcomes, [c.id]: o })} /> {o === "met" ? "Met" : o === "partly" ? "Partly" : "Missed"}</label>))}
            </div>
          </fieldset>))}
        <fieldset className="closeout-crit"><legend>Focus</legend>
          <div className="seg5" role="radiogroup" aria-label="Focus">
            {[1, 2, 3, 4, 5].map((f) => <label key={f} className={`seg-opt${focus === f ? " on" : ""}`}><input type="radio" name="focus" checked={focus === f} onChange={() => setFocus(f)} /> {f}</label>)}
          </div>
        </fieldset>
        {unfinished.length > 0 && <fieldset className="closeout-crit"><legend>Not finished — where does it go?</legend>
          {unfinished.map((i) => (
            <div key={i.id} className="closeout-item" data-testid="closeout-item">
              <span className="ptext">{i.text}{(i.carried ?? 0) > 0 ? <span className="small warn-text"> · carried {i.carried}× before</span> : null}</span>
              <div className="seg4" role="radiogroup" aria-label={`Where ${i.text} goes`}>
                {CARRY.map((c) => <label key={c.id} className={`seg-opt${carry[i.id] === c.id ? " on" : ""}`}><input type="radio" name={`c-${i.id}`} checked={carry[i.id] === c.id} onChange={() => setCarry({ ...carry, [i.id]: c.id })} /> {c.label}</label>)}
              </div>
            </div>))}
        </fieldset>}
        {done.length > 0 && <p className="small">Done: {done.map((i) => i.text).join(", ")} ✓</p>}
        <label className="field">One line on how it went (optional)<input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></label>
        <div className="controls">
          <button type="button" className="btn primary" data-testid="closeout-save" onClick={() => onSave({ criteria: Object.fromEntries(w.criteria.map((c) => [c.id, { outcome: outcomes[c.id] ?? "missed", count: c.count }])), focus, note, carry })}>Save close-out</button>
          <button type="button" className="btn" onClick={onCancel}>Not now</button>
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- analysis
function Analysis({ ws, today, now, note: given, onGive, onDrop }: { ws: Workspace; today: string; now: string; note?: string | null; onGive: (itemId: string) => void; onDrop: (itemId: string) => void }) {
  // Today first (slice 47: a 7-day default mixed earlier days into what looked like today).
  const [range, setRange] = useState<"day" | "week">("day");
  const [note, setNote] = useState<string | null>(null);
  const from = range === "day" ? today : addDays(today, -6);
  const s = stats(ws.windows ?? [], ws.planItems ?? [], from, today, now);
  const mt = multitaskWins(ws.windows ?? [], ws.planItems ?? [], from, today);
  const max = Math.max(1, ...s.byCategory.map((c) => c.plannedMin));
  return (
    <section className="card" aria-labelledby="did-h" data-testid="windows-analysis">
      <div className="controls" style={{ justifyContent: "space-between", flexWrap: "wrap", rowGap: 8 }}>
        <h2 id="did-h" style={{ margin: 0 }}>How you did</h2>
        <div className="plan-focus" role="group" aria-label="Range" style={{ flex: "none", contain: "none" }}>
          <button type="button" className="chip" aria-pressed={range === "day"} onClick={() => setRange("day")}>Today</button>
          <button type="button" className="chip" aria-pressed={range === "week"} onClick={() => setRange("week")}>7 days</button>
        </div>
      </div>
      <div className="windows-score">
        <strong data-testid="analysis-score" className={s.score !== null && s.score >= 0.85 ? "pos" : ""}>{pct(s.score)}</strong>
        <span className="small"><span className="muted" data-testid="analysis-range">{range === "day" ? `Today, ${prettyDate(today)}` : `${prettyDate(from)} – ${prettyDate(today)}`} · windows that have started</span><br />{s.score === null ? "A score shows once a window with plans ends." : s.score >= 0.85 ? "At or above your 85% bar." : `${Math.round(85 - s.score * 100)} points under your 85% bar.`}<br />
          <span className="muted">{s.met} of {s.planned} points · {s.windowsClosed} of {s.windowsTotal} windows closed{s.focus ? ` · focus ${s.focus}/5` : ""}</span><br />
          {mt.length > 0 && <><span className="multi-win" data-testid="analysis-multi">⚡ {mt.length} multitasking win{mt.length === 1 ? "" : "s"}: {mt.slice(0, 2).map((m) => `${m.a.title} + ${m.b.title} (${fmtMin(m.minutes)} together)`).join("; ")}{mt.length > 2 ? ` and ${mt.length - 2} more` : ""}</span><br /></>}
          {(() => { const l = headStartLine(headStartRecord(ws.windows ?? [], ws.planItems ?? [], from, today, now)); return l ? <><span className="muted" data-testid="analysis-headstart">Windows: {l}</span><br /></> : null; })()}
          <span className="muted">Each done plan scores by priority: high 3, medium 2, low 1.</span></span>
      </div>
      {s.byCategory.length > 0 && <><h3 className="small muted">Planned vs closed time</h3>
        <ul className="windows-bars">{s.byCategory.map((c) => (
          <li key={c.id}><span className="small">{c.label}</span><span className="small muted">{hrs(c.plannedMin)} planned · <strong>{hrs(c.doneMin)}</strong></span>
            <span className="bar" aria-hidden="true"><span style={{ width: `${(c.plannedMin / max) * 100}%`, background: "var(--line)" }} /><span style={{ width: `${(c.doneMin / max) * 100}%`, background: c.color }} /></span></li>))}</ul></>}
      {s.sleepMinPerNight !== null && <p className={`small ${s.sleepMinPerNight < MIN_SLEEP_H * 60 ? "warn-text" : "muted"}`}>Sleep planned: {hrs(s.sleepMinPerNight)} a night{s.sleepMinPerNight < MIN_SLEEP_H * 60 ? " — under 7 h. Reviews of sleep research link that to worse health and performance." : ""}</p>}
      {s.byHour.some((h) => h.score !== null) && <><h3 className="small muted">Your best hours</h3>
        <div className="windows-hours" aria-label="Score by time of day">{s.byHour.map((h) => (
          <span key={h.hour} title={`${h.hour}:00 ${pct(h.score)}`} style={{ opacity: h.score === null ? 0.25 : 0.35 + h.score * 0.65 }}><b>{h.hour}</b>{pct(h.score)}</span>))}</div></>}
      {s.carryRate !== null && <p className="small muted">Carried over: {pct(s.carryRate)} of plans worked on in windows.</p>}
      {s.stuck.length > 0 && <div className="callout warn card" data-testid="analysis-stuck"><strong>Needs a decision</strong>
        {s.stuck.map((i) => (
          <div key={i.id} className="controls" style={{ justifyContent: "space-between" }}><span className="ptext">{i.text} — carried {i.carried}×</span>
            <span className="controls"><button type="button" className="btn primary" onClick={() => { setNote(null); onGive(i.id); }}>Give it a window…</button><button type="button" className="btn" onClick={() => { onDrop(i.id); setNote(`${i.text} dropped.`); }}>Drop</button></span></div>))}</div>}
      {(note ?? given) && <p className="small" role="status" data-testid="analysis-note">{note ?? given}</p>}
    </section>
  );
}

// ---------------------------------------------------------------- styles and what-if
const BUDGET_ROWS: Array<{ id: keyof DayBudget; label: string }> = [
  { id: "sleep", label: "Sleep" }, { id: "work", label: "Work" }, { id: "training", label: "Workout + travel" }, { id: "chores", label: "Chores + cooking" }, { id: "meals", label: "Meals, getting ready" },
];
function StyleWhatIf({ routine, onStyle }: { routine: Routine; onStyle: (s: PlanStyle) => void }) {
  const now = budgetOf(routine);
  const [next, setNext] = useState<DayBudget>(() => ({ ...now }));
  const cmp = compare(now, next);
  return (
    <section className="card" aria-labelledby="style-h" data-testid="windows-style">
      <h2 id="style-h">Planning style</h2>
      <div className="windows-styles" role="radiogroup" aria-label="Planning style">
        {STYLES.map((s) => (
          <label key={s.id} className={`style-card${routine.style === s.id ? " on" : ""}`}>
            <input type="radio" name="style" checked={routine.style === s.id} onChange={() => onStyle(s.id)} />
            <strong>{s.label}</strong><span className="small muted">{s.who}</span><span className="small">{s.how}</span>
          </label>))}
      </div>
      <p className="small muted">A new style shapes days you build or rebuild from now on.</p>
      <h2 style={{ marginTop: 16 }}>What if I compress my day?</h2>
      <table className="whatif"><thead><tr><th>Hours a workday</th><th>Now</th><th>What if</th></tr></thead>
        <tbody>{BUDGET_ROWS.map((r) => (
          <tr key={r.id}><td>{r.label}</td><td>{now[r.id]}</td>
            <td><input aria-label={`What-if ${r.label}`} inputMode="decimal" value={String(next[r.id])} onChange={(e) => { const v = Number(e.target.value.replace(",", ".")); if (!Number.isNaN(v) && v >= 0 && v <= 24) setNext({ ...next, [r.id]: v }); }} /></td></tr>))}
          <tr><td><strong>Free for growth</strong></td><td>{now.free}</td><td><strong>{Math.max(0, Math.round((now.free + cmp.gained) * 100) / 100)}</strong></td></tr>
        </tbody></table>
      <div className="controls">
        <button type="button" className="chip" onClick={() => setNext({ ...next, chores: Math.round(now.chores * 50) / 100 })}>Batch cooking (chores ÷ 2)</button>
        <button type="button" className="chip" onClick={() => setNext({ ...next, training: Math.max(0, now.training - 0.25) })}>Combine travel with errands</button>
        <button type="button" className="chip" onClick={() => setNext({ ...next, sleep: 6 })}>Try 3 × 2 h sleeps</button>
        <button type="button" className="chip" onClick={() => setNext({ ...now })}>Reset</button>
      </div>
      <p data-testid="whatif-result"><strong className={cmp.gained > 0 ? "pos" : ""}>{cmp.gained >= 0 ? "+" : ""}{cmp.gained} h a day · {cmp.perWeek >= 0 ? "+" : ""}{cmp.perWeek} h a week</strong> for growth.</p>
      {cmp.sleepWarning && <p className="callout warn card small" role="alert" data-testid="whatif-sleep">Under {MIN_SLEEP_H} h of sleep. A 2021 review for the National Sleep Foundation found no benefit from short split sleeps and linked the sleep they cut to worse health and performance; with daily training, recovery suffers first. Keep the total and split it instead (e.g. 6 h at night + a 90-minute nap).</p>}
    </section>
  );
}

// ---------------------------------------------------------------- Claude
function ClaudeRoundTrip({ ws, routine, today, onApply }: { ws: Workspace; routine: Routine; today: string; onApply: (p: PlanImport) => string[] }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [text, setText] = useState("");
  const plan = useMemo(() => (text.trim() ? parsePlan(text) : null), [text]);
  const brief = () => briefFor(routine, ws.windows ?? [], ws.planItems ?? [], today);
  return (
    <section className="card" aria-labelledby="claude-h" data-testid="windows-claude">
      <h2 id="claude-h">Plan with Claude</h2>
      <p className="small muted">Talk your windows through in the Claude app. Only your must-haves, windows, scores and open plans are shared — never your finances. With the NORTH connector (Settings → Sync, devices and Claude) Claude reads your plans and sends windows straight here for you to approve; without it, copy and paste.</p>
      <ol className="claude-steps">
        <li><strong>Copy my week for Claude</strong>
          <button type="button" className="btn primary" data-testid="claude-copy" onClick={async () => {
            try { await navigator.clipboard.writeText(brief()); setMsg("Copied. Paste it into a new Claude chat and talk it through."); }
            catch { setMsg("Copy did not work here. Select the text below and copy it."); }
            try { window.open("https://claude.ai/new", "_blank", "noopener"); } catch { /* the copy still worked */ }
          }}>Copy and open Claude</button>
          {msg && <span className="small muted" role="status">{msg}</span>}
          <details className="small"><summary>See what is shared</summary><pre className="claude-brief" data-testid="claude-brief">{brief()}</pre></details></li>
        <li><strong>Talk it through</strong><span className="small muted">e.g. “Fit 3 h of growth around a 6am workout and keep 7.5 h sleep.” Claude ends with a north-plan block.</span></li>
        <li><strong>Bring the plan back</strong>
          <label className="field">Paste Claude’s reply<textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} data-testid="claude-paste" placeholder="Paste the whole reply here" /></label>
          <button type="button" className="btn" onClick={async () => { try { setText(await navigator.clipboard.readText()); } catch { setMsg("Paste with a long press in the box instead."); } }}>Paste from Claude</button></li>
      </ol>
      {plan && (
        <div className="claude-preview" data-testid="claude-preview">
          {plan.errors.map((e, i) => <p key={i} className="small error">{e}</p>)}
          {plan.windows.length > 0 && <>
            <h3 style={{ fontSize: 15 }}>Preview · {plan.windows.length} window{plan.windows.length === 1 ? "" : "s"} on {[...new Set(plan.windows.map((w) => w.date))].length} day(s)</h3>
            <ul className="small">{plan.windows.slice(0, 40).map((w, i) => <li key={i}>{prettyDate(w.date)} {time(w.start)}–{time(w.end)} · <strong>{w.title}</strong>{w.criteria.length ? ` · ${w.criteria.map((c) => c.text + (c.target ? ` (${c.target})` : "")).join("; ")}` : ""}</li>)}</ul>
            <p className="small muted">Applying replaces the open windows on those days; closed windows and their scores stay.</p>
            <button type="button" className="btn primary" data-testid="claude-apply" onClick={() => { const days = onApply(plan); setText(""); setMsg(`Applied to ${days.length} day(s).`); }}>Apply this plan</button>
          </>}
        </div>)}
    </section>
  );
}

// ---------------------------------------------------------------- Claude's proposals (slice 33)
/** Plans Claude sent through the NORTH connector, waiting for the owner: preview, Approve or Dismiss. */
function ClaudeProposals({ cloudKey, onApprove }: { cloudKey: string; onApprove: (p: Proposal) => { days: number; plans: number } }) {
  const [list, setList] = useState<Proposal[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => { void fetchProposals(cloudKey).then((p) => { if (live) setList(p); }); };
    load();
    const onShow = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onShow);
    return () => { live = false; document.removeEventListener("visibilitychange", onShow); };
  }, [cloudKey]);
  const drop = async (id: string) => { setList((l) => l.filter((p) => p.id !== id)); await dismissProposal(cloudKey, id); };
  if (!list.length && !msg) return null;
  return (<>
    {list.map((p) => {
      const days = [...new Set(p.windows.map((w) => w.date))].sort();
      return (
        <section key={p.id} className="card proposal" data-testid="proposal" aria-label="Claude suggests a plan">
          <div className="controls" style={{ justifyContent: "space-between" }}>
            <strong>Claude suggests</strong><span className="badge st-ok">{p.windows.length} window{p.windows.length === 1 ? "" : "s"}{p.plans.length ? ` · ${p.plans.length} plan${p.plans.length === 1 ? "" : "s"}` : ""}</span>
          </div>
          {p.note && <p className="small" style={{ margin: "6px 0" }}>{p.note}</p>}
          <ul className="small proposal-list">
            {p.windows.slice(0, 30).map((w, i) => <li key={i}>{prettyDate(w.date)} {w.start}–{w.end} · <strong>{w.title}</strong>{w.criteria.length ? ` · ${w.criteria.map((c) => c.text + (c.target ? ` (${c.target})` : "")).join("; ")}` : ""}</li>)}
            {p.plans.map((x, i) => <li key={`p${i}`}>◆ {x.text}{x.due ? ` · ${prettyDate(x.due)}` : ""}</li>)}
          </ul>
          {days.length > 0 && <p className="small muted">Approving replaces the open windows on {days.length === 1 ? prettyDate(days[0]!) : `${days.length} days`}; closed windows and their scores stay.</p>}
          <div className="controls">
            <button type="button" className="btn primary" data-testid="proposal-approve" onClick={async () => { const r = onApprove(p); setMsg(`Approved: ${r.days} day(s) planned${r.plans ? `, ${r.plans} plan(s) added` : ""}.`); await drop(p.id); }}>Approve</button>
            <button type="button" className="btn ghost" data-testid="proposal-dismiss" onClick={() => void drop(p.id)}>Dismiss</button>
          </div>
        </section>);
    })}
    {msg && <p className="small" role="status" data-testid="proposal-msg">{msg}</p>}
  </>);
}

// ---------------------------------------------------------------- routine
function RoutineSheet({ routine, onClose, onSave }: { routine: Routine; onClose: () => void; onSave: (r: Routine) => void }) {
  const [r, setR] = useState<Routine>(routine);
  const setM = (id: string, patch: Partial<MustHave>) => setR({ ...r, mustHaves: r.mustHaves.map((m) => (m.id === id ? { ...m, ...patch } : m)) });
  return (
    <Modal open onClose={onClose} title="Your must-haves">
      <div className="grid" style={{ gap: 12 }} data-testid="routine-sheet">
        <p className="small muted">These are protected in every day NORTH builds. The time between them becomes growth windows.</p>
        {r.mustHaves.map((m) => (
          <fieldset key={m.id} className="must-row" aria-label={m.title}>
            <div className="controls">
              <input aria-label="Must-have name" value={m.title} maxLength={60} onChange={(e) => setM(m.id, { title: e.target.value })} style={{ flex: "1 1 140px" }} />
              <select aria-label={`${m.title} kind`} value={m.category} onChange={(e) => setM(m.id, { category: e.target.value as WindowCategory })}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
            </div>
            <div className="controls">
              <label className="field">From<input type="time" aria-label={`${m.title} from`} value={m.start} onChange={(e) => setM(m.id, { start: e.target.value })} /></label>
              <label className="field">To<input type="time" aria-label={`${m.title} to`} value={m.end} onChange={(e) => setM(m.id, { end: e.target.value })} /></label>
              <button type="button" className="btn ghost danger" aria-label={`Remove ${m.title}`} onClick={() => setR({ ...r, mustHaves: r.mustHaves.filter((x) => x.id !== m.id) })}>Remove</button>
            </div>
            <div className="controls" role="group" aria-label={`${m.title} days`}>
              {DAYS.map((d, i) => <button key={d} type="button" className="chip" aria-pressed={m.days.includes(i)} onClick={() => setM(m.id, { days: m.days.includes(i) ? m.days.filter((x) => x !== i) : [...m.days, i].sort() })}>{d}</button>)}
            </div>
          </fieldset>))}
        <button type="button" className="btn" onClick={() => setR({ ...r, mustHaves: [...r.mustHaves, { id: uid(), title: "New must-have", category: "other", start: "12:00", end: "13:00", days: [1, 2, 3, 4, 5] }] })}>+ Add must-have</button>
        <div className="grid g2" style={{ gap: 10 }}>
          <label className="field">Growth window length<select value={r.windowMin} onChange={(e) => setR({ ...r, windowMin: Number(e.target.value) })}>{[30, 60, 90, 120, 180, 240].map((x) => <option key={x} value={x}>{x >= 60 ? `${x / 60} h` : `${x} min`}</option>)}</select></label>
          <label className="field">Day starts<input type="time" value={r.dayStart} onChange={(e) => setR({ ...r, dayStart: e.target.value })} /></label>
          <label className="field">Day ends<input type="time" value={r.dayEnd} onChange={(e) => setR({ ...r, dayEnd: e.target.value })} /></label>
        </div>
        <AlertPicker value={r.alerts} onChange={(a) => setR({ ...r, alerts: a })} target={null} label="Default alerts before each window closes" testid="routine-alerts" />
        <div className="controls">
          <button type="button" className="btn primary" onClick={() => onSave(r)}>Save must-haves</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- Windows v2 sheets (slice 39)
const lenLabel = (m: number) => (m >= 60 ? `${m % 60 ? (m / 60).toFixed(1) : m / 60} h` : `${m} min`);

/** Start a window now: active with a length, or rest until a time; label optional; plans from the tray. */
function StartSheet({ windows, items, count, routine, rest, now, tray, onClose, onStart }: { windows: TimeWindow[]; items: PlanItem[]; count: number; routine: Routine; rest: boolean; now: string; tray: PlanItem[]; onClose: () => void; onStart: (o: StartOptions, itemIds: string[]) => void }) {
  const block = blocksOf(routine).find((b) => !b.rest && b.start <= now.slice(11, 16) && now.slice(11, 16) < (b.end > b.start ? b.end : "24:00"));
  const [isRestW, setRest] = useState(rest);
  const [minutes, setMinutes] = useState(block?.windowMin ?? routine.windowMin);
  const [custom, setCustom] = useState("");
  const [until, setUntil] = useState("08:00");
  const [title, setTitle] = useState("");
  const [pick, setPick] = useState<string[]>([]);
  const len = Number(custom) > 0 ? Number(custom) : minutes;
  // Slice 45: the start is the current minute unless I change it.
  const [startT, setStartT] = useState(now.slice(11, 16));
  const endPreview = isRestW ? until : (() => { const m = +startT.slice(0, 2) * 60 + +startT.slice(3) + len; return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; })();
  const suggestion = isRestW ? suggestLabel({ rest: true, category: "sleep", start: `${now.slice(0, 11)}${startT}` }, []) : `Window ${count + 1} · ${startT}`;
  return (
    <Modal open onClose={onClose} title={isRestW ? "Rest window" : "Start a window"}>
      <div className="grid" style={{ gap: 12 }} data-testid="start-sheet">
        <div className="plan-mode" role="group" aria-label="Kind of window" style={{ gridTemplateColumns: "1fr 1fr", margin: 0 }}>
          <button type="button" aria-pressed={!isRestW} onClick={() => setRest(false)}>Active</button>
          <button type="button" aria-pressed={isRestW} onClick={() => setRest(true)}>Rest · inactive</button>
        </div>
        {!isRestW && <label className="field">Starts<input type="time" value={startT} onChange={(e) => e.target.value && setStartT(e.target.value)} data-testid="start-time" /></label>}
        {isRestW ? (
          <label className="field">Rest until<input type="time" value={until} onChange={(e) => setUntil(e.target.value)} data-testid="rest-until" /></label>
        ) : (<>
          <div role="group" aria-label="Length" className="controls">
            {WINDOW_LENGTHS.map((m) => <button key={m} type="button" className="chip" aria-pressed={!custom && minutes === m} onClick={() => { setMinutes(m); setCustom(""); }}>{lenLabel(m)}</button>)}
          </div>
          <label className="field">Or minutes<input inputMode="numeric" value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder={block ? `${block.name}: ${lenLabel(block.windowMin)}` : "e.g. 75"} /></label>
        </>)}
        {(() => {
          // Slice 51: the window you are about to start, checked against the day's windows.
          const day = now.slice(0, 10);
          const draft = { id: "draft", date: day, ...stamps(day, startT, endPreview), title: suggestion, category: isRestW ? "sleep" : "growth", must: false, criteria: [], itemIds: [], alerts: [], createdAt: "", rest: isRestW } as TimeWindow;
          const clash = windowRelations(draft, windows).find((r) => r.kind !== "near");
          return <OverlapNote draft={draft} windows={windows} items={items} actions={clash && !isRestW && clash.other.end.slice(0, 10) === day && clash.other.end.slice(11, 16) > startT
            && <button type="button" className="btn" data-testid="start-after" onClick={() => setStartT(clash.other.end.slice(11, 16))}>Start at {clash.other.end.slice(11, 16)} instead</button>} />;
        })()}
        <p className="small" data-testid="start-preview"><strong>{startT}–{endPreview}</strong> · {startT === now.slice(11, 16) ? "from now" : `from ${startT}`}, {zone()} time{block && !isRestW ? ` · ${block.name} block` : ""}</p>
        <label className="field">Label (optional)<input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder={`Skip it and NORTH calls it “${suggestion}”`} data-testid="start-title" /></label>
        {!isRestW && tray.length > 0 && <fieldset className="window-criteria"><legend className="small muted">Plans for this window</legend>
          {tray.slice(0, 12).map((i) => <label key={i.id} className="check"><input type="checkbox" checked={pick.includes(i.id)} onChange={(e) => setPick(e.target.checked ? [...pick, i.id] : pick.filter((x) => x !== i.id))} /> {i.text}</label>)}
        </fieldset>}
        <div className="controls">
          <button type="button" className="btn primary" data-testid="start-go" onClick={() => onStart(isRestW ? { rest: true, end: until, title } : { minutes: len, title, start: startT }, isRestW ? [] : pick)}>{isRestW ? "Start rest" : `Start · ${startT}`}</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}

/** Tap a plan in the tray (phones): choose a window, an empty slot, or start one now. */
function PlaceSheet({ item, windows, slots, onClose, onWindow, onSlot, onNow, onEdit, onMove, onDelete }: { item: PlanItem; windows: TimeWindow[]; slots: Slot[]; onClose: () => void; onWindow: (id: string) => void; onSlot: (s: Slot) => void; onNow: () => void; onEdit: () => void; onMove: () => void; onDelete: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <Modal open onClose={onClose} title={item.text}>
      <div className="grid" style={{ gap: 8 }} data-testid="place-sheet">
        {/* Slice 69: change, move or delete first, then put it in a window. */}
        <div className="place-acts">
          <button type="button" className="btn" data-testid="place-move" onClick={onMove}>Move</button>
          <button type="button" className="btn" data-testid="place-edit" onClick={onEdit}>Edit</button>
          {!sure ? <button type="button" className="btn danger" data-testid="place-delete" onClick={() => setSure(true)}>Delete</button>
            : <button type="button" className="btn danger" data-testid="place-delete-yes" onClick={onDelete}>Delete “{item.text.length > 24 ? `${item.text.slice(0, 24)}…` : item.text}”</button>}
        </div>
        <h3 className="small muted" style={{ margin: "6px 0 0" }}>Put it in a window</h3>
        {windows.map((w) => <button key={w.id} type="button" className="btn" data-testid="place-window" onClick={() => onWindow(w.id)}>{time(w.start)}–{time(w.end)} · {w.title}</button>)}
        {slots.slice(0, 6).map((s) => <button key={s.start} type="button" className="btn ghost" data-testid="place-slot" onClick={() => onSlot(s)}>Empty {time(s.start)}–{time(s.end)} · {s.blockName}</button>)}
        <button type="button" className="btn primary" onClick={onNow}>Start a window now with it</button>
      </div>
    </Modal>
  );
}

const PRESET: DayBlock[] = [
  { id: "night", name: "Night", start: "00:00", end: "08:00", windowMin: 480, rest: true },
  { id: "morning", name: "Morning", start: "08:00", end: "12:00", windowMin: 180, rest: false },
  { id: "afternoon", name: "Afternoon", start: "12:00", end: "18:00", windowMin: 120, rest: false },
  { id: "evening", name: "Evening", start: "18:00", end: "22:00", windowMin: 60, rest: false },
];
/** General settings: the default window length, blocks of the day with their own lengths, alerts. */
function SettingsSheet({ routine, onClose, onSave, onMustHaves }: { routine: Routine; onClose: () => void; onSave: (r: Routine) => void; onMustHaves: () => void }) {
  const [r, setR] = useState<Routine>(routine);
  const blocks = r.blocks ?? [];
  const setB = (id: string, patch: Partial<DayBlock>) => setR({ ...r, blocks: blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)) });
  return (
    <Modal open onClose={onClose} title="Windows settings">
      <div className="grid" style={{ gap: 12 }} data-testid="windows-settings">
        <label className="field">Default window length<select value={WINDOW_LENGTHS.includes(r.windowMin) ? r.windowMin : 0} data-testid="default-length" onChange={(e) => Number(e.target.value) && setR({ ...r, windowMin: Number(e.target.value) })}>
          {WINDOW_LENGTHS.map((m) => <option key={m} value={m}>{lenLabel(m)}</option>)}{!WINDOW_LENGTHS.includes(r.windowMin) && <option value={0}>{lenLabel(r.windowMin)}</option>}</select></label>
        <label className="check"><input type="checkbox" data-testid="auto-place" checked={r.autoPlace !== false} onChange={(e) => setR({ ...r, autoPlace: e.target.checked })} /> Put today's plans with no window into the next window or free slot when it starts</label>
        <label className="check"><input type="checkbox" data-testid="clock-remind" checked={r.clockRemind !== false} onChange={(e) => setR({ ...r, clockRemind: e.target.checked })} /> Remind me to clock in to windows I set for later (10 min before, then 5 and 15 min after the start)</label>
        <h3 style={{ margin: "4px 0 0" }}>Blocks of the day</h3>
        <p className="small muted">Split the day into parts, each with its own window length, or mark one as rest. Empty slots are laid out from these.</p>
        {blocks.length === 0 && <p className="small">No blocks: the whole day ({r.dayStart}–{r.dayEnd}) uses the default length.</p>}
        {blocks.map((b) => (
          <fieldset key={b.id} className="must-row" aria-label={b.name} data-testid="block-row">
            <div className="controls">
              <input aria-label="Block name" value={b.name} maxLength={40} onChange={(e) => setB(b.id, { name: e.target.value })} style={{ flex: "1 1 120px" }} />
              <label className="check"><input type="checkbox" checked={b.rest} onChange={(e) => setB(b.id, { rest: e.target.checked })} /> Rest</label>
            </div>
            <div className="controls">
              <label className="field">From<input type="time" aria-label={`${b.name} from`} value={b.start} onChange={(e) => setB(b.id, { start: e.target.value })} /></label>
              <label className="field">To<input type="time" aria-label={`${b.name} to`} value={b.end} onChange={(e) => setB(b.id, { end: e.target.value })} /></label>
              {!b.rest && <label className="field">Windows of<select aria-label={`${b.name} window length`} value={b.windowMin} onChange={(e) => setB(b.id, { windowMin: Number(e.target.value) })}>{[...new Set([...WINDOW_LENGTHS, b.windowMin])].sort((x, y) => x - y).map((m) => <option key={m} value={m}>{lenLabel(m)}</option>)}</select></label>}
              <button type="button" className="btn ghost danger" aria-label={`Remove ${b.name}`} onClick={() => setR({ ...r, blocks: blocks.filter((x) => x.id !== b.id) })}>Remove</button>
            </div>
          </fieldset>))}
        <div className="controls">
          <button type="button" className="btn" data-testid="add-block" onClick={() => { const last = blocks.at(-1); setR({ ...r, blocks: [...blocks, { id: uid(), name: "New block", start: last?.end ?? r.dayStart, end: r.dayEnd, windowMin: r.windowMin, rest: false }] }); }}>+ Add block</button>
          {blocks.length === 0 && <button type="button" className="btn ghost" data-testid="preset-blocks" onClick={() => setR({ ...r, blocks: PRESET.map((b) => ({ ...b, id: uid() })) })}>Use night · morning · afternoon · evening</button>}
        </div>
        <AlertPicker value={r.alerts} onChange={(a) => setR({ ...r, alerts: a })} target={null} label="Default alerts before each window closes" testid="routine-alerts" />
        <div className="controls">
          <button type="button" className="btn primary" data-testid="settings-save" onClick={() => onSave(r)}>Save settings</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn ghost" onClick={onMustHaves}>Must-haves (for what-if)</button>
        </div>
      </div>
    </Modal>
  );
}
