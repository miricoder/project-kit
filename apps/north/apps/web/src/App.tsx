import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import { useStore } from "./store.tsx";
import { GoalsTab } from "./views/GoalsTab.tsx";
import { isOldWorkspaceLink, useRoute, type Route } from "./route.ts";
import { openMoney } from "./moneyNav.ts";
import { todayISO, prettyDate, prettyTime } from "./time.ts";
import { Icon, Logo, Modal } from "./components/ui.tsx";
import { InstallButton, UpdateBanner } from "./install.tsx";
import { ReceiptDialog } from "./components/server.tsx";
import { CommandPalette, QuickAdd } from "./components/overlays.tsx";
import { Today } from "./views/Today.tsx";
import { Forecast } from "./views/Forecast.tsx";
import { Settings } from "./views/Settings.tsx";
import { AssistantChip } from "./assistant/Assistant.tsx";
import { Plan } from "./views/Plan.tsx";
import { Goals } from "./views/Goals.tsx";
import { useReminderAlerts } from "./reminders.ts";
import { useViewportPin } from "./viewportPin.ts";
import { useCloudSync } from "./cloud.ts";
import { useDeviceSync } from "./devicesync.ts";
import { pendingPair, usePairLink, usePairStatus } from "./pairing.ts";
import { DevicesButton, SyncBanner, SyncChip } from "./components/SyncPrompt.tsx";
import { EmailFollowUp } from "./components/EmailFollowUp.tsx";
import { snapshot } from "@north/domain";
import { usd0 } from "./fmt.ts";
import { useLayout } from "./layout.ts";
import { scrollToWhenReady } from "./scrollTo.ts";
import { MenuIcon, MenuSheet, MoreSheet, Nav1, NewLayoutCard, StatusDot, TAB_TITLE, tabOf, type PlanMode, type Tab } from "./components/Shell1.tsx";
import { Archive } from "./components/Archive.tsx";
import { TourCard, TourList, TourPlayer, useTour } from "./components/Tour.tsx";
import type { TourGo } from "./tour/steps.ts";
import { SafetyCard } from "./components/SafetyCard.tsx";
import { IMPORT_FLAG } from "./components/ImportPackage.tsx";

const readPlanMode = (): PlanMode => { try { const m = localStorage.getItem("north.plan.mode"); return m === "timeline" || m === "trips" ? m : "windows"; } catch { return "windows"; } };

const NAV: Array<{ r: Route; label: string; icon: () => ReactElement }> = [
  { r: "today", label: "Compass", icon: Icon.today },
  { r: "goals", label: "Goals", icon: Icon.goals },
  { r: "plan", label: "Plan", icon: Icon.plan },
  { r: "forecast", label: "Forecast", icon: Icon.forecast },
  { r: "settings", label: "Settings", icon: Icon.settings },
];
const TITLES: Record<Route, string> = { today: "Compass", goals: "Goals and habits", plan: "Plan", forecast: "Forecast", settings: "Settings", mygoals: "Goals" };

function readTheme(): "dark" | "light" {
  try { const t = localStorage.getItem("north.theme"); if (t === "light" || t === "dark") return t; } catch { /* storage unavailable */ }
  return "dark";
}

export function App() {
  const { ws, dispatch, online, savedAt, saveError, phase, queued, lock, server, receipt, clearReceipt, notice, tour } = useStore();
  const [route, go] = useRoute();
  // Slice 93: an old "#/workspace" link (bookmark, Home Screen, email) opens Compass's Money section.
  useEffect(() => {
    const f = () => { if (isOldWorkspaceLink()) { openMoney("transactions"); go("today"); } };
    f(); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [palette, setPalette] = useState(false);
  const [quick, setQuick] = useState(false);
  const [theme, setTheme] = useState(readTheme);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [leaveDemo, setLeaveDemo] = useState(false);
  const today = todayISO();
  // Slice 109: during the walkthrough the sample day is on screen; reminders and sync keep to your own data.
  const live = phase === "ready" && !tour.active ? ws : null;
  useReminderAlerts(live);
  useViewportPin();
  useCloudSync(live);
  useDeviceSync(live, (next) => dispatch({ type: "remote", ws: next }));
  usePairLink(live, (next) => dispatch({ type: "remote", ws: next }));
  const pair = usePairStatus();
  // Slice 104: the Release 1 layout, or the classic one (one tap in ⋯ or More; ?classic in the address).
  const r1 = useLayout() === "r1";
  const [planMode, setPlanMode] = useState<PlanMode>(readPlanMode);
  const [settingsTab, setSettingsTab] = useState<"settings" | "data">("settings");
  const [more, setMore] = useState(false);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    const f = (e: Event) => { const d = (e as CustomEvent).detail; setPlanMode(d === "timeline" || d === "trips" || d === "windows" ? d : readPlanMode()); };
    addEventListener("north-plan-mode", f); addEventListener("north-plan-mode-now", f);
    return () => { removeEventListener("north-plan-mode", f); removeEventListener("north-plan-mode-now", f); };
  }, []);
  const tab = tabOf(route, planMode, settingsTab);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0D1420" : "#F7F9FC");
    try { localStorage.setItem("north.theme", theme); } catch { /* per-viewer convenience only */ }
  }, [theme]);
  const toggleTheme = useCallback(() => setTheme((t) => (t === "dark" ? "light" : "dark")), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette(true); }
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(tag)) { e.preventDefault(); setPalette(true); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  const title = r1 ? (route === "goals" ? "Goals · Archive" : route === "forecast" ? "Forecast · Archive" : TAB_TITLE[tab]) : TITLES[route];
  useEffect(() => { document.title = `${title} · NORTH`; }, [title]);

  const goto = useCallback((r: Route) => { go(r); setTimeout(() => document.getElementById("main")?.focus({ preventScroll: true }), 0); }, [go]);
  const openTab = useCallback((t: Tab | "goals" | "forecast") => {
    setFocusId(null);
    if (t === "today" || t === "timeline" || t === "trips") {
      const m: PlanMode = t === "today" ? "windows" : t;
      try { localStorage.setItem("north.plan.mode", m); } catch { /* per-device convenience */ }
      dispatchEvent(new CustomEvent("north-plan-mode", { detail: m }));
      goto("plan");
    } else if (t === "money") goto("today");
    else if (t === "settings" || t === "data") { setSettingsTab(t); goto("settings"); if (t === "data") scrollToWhenReady("data-h"); }
    else if (t === "mygoals") goto("mygoals");
    else goto(t === "archive" ? "goals" : t);
  }, [goto]);
  // Slice 107: Release 1 opens on Today (Plan → windows). The installed app starts at "#/today", which is Money in Release 1.
  // Once per unlock (not on every tap of Money); an address with any other page keeps that page.
  const openedOnToday = useRef(false);
  useEffect(() => {
    if (phase !== "ready") { openedOnToday.current = false; return; }
    if (openedOnToday.current) return;
    openedOnToday.current = true;
    if (r1 && (!location.hash || location.hash === "#/" || location.hash === "#/today")) openTab("today");
  }, [phase, r1, openTab]);
  // Slice 109: Show me around.
  const [tourList, setTourList] = useState(false);
  const [tourRun, setTourRun] = useState<{ demo: string; step: number } | null>(null);
  const { begin: tourBegin, end: tourEnd } = useTour();
  const tourGo = useCallback((g: TourGo) => openTab(g === "archive" ? "goals" : g), [openTab]);
  const playTour = useCallback((demo: string, step = 0) => { setTourList(false); tourBegin(); setTourRun({ demo, step }); }, [tourBegin]);
  const exitTour = useCallback(() => { setTourRun(null); tourEnd(); }, [tourEnd]);
  // Locking (or the sample being dropped any other way) ends the walkthrough.
  useEffect(() => { if (tourRun && (phase !== "ready" || !tour.active)) setTourRun(null); }, [phase, tour.active, tourRun]);
  const pinned = ws?.modules.filter((m) => m.pinned) ?? [];
  const nav = (where: "side" | "bottom") => (
    <nav aria-label="Primary" className={where === "bottom" ? "bottomnav" : undefined}>
      {NAV.map((n) => (
        <a key={n.r} href={`#/${n.r}`} className="navlink" aria-current={route === n.r ? "page" : undefined}
          onClick={(e) => { e.preventDefault(); setFocusId(null); goto(n.r); }}>
          <n.icon />{n.label}
        </a>))}
    </nav>
  );

  const chips = (<>
            <span className={`chip ${online ? "ok" : "warn"}`}><span className="dot" />{online ? "Online" : "Offline — working locally"}</span>
            {server.link?.linked
              ? <span className={`chip ${queued ? "warn" : "ok"}`}><span className="dot" />Sync on · {queued ? `${queued} change${queued === 1 ? "" : "s"} waiting` : "up to date"}</span>
              : ws ? <SyncChip ws={ws} queued={queued} /> : null}
            <AssistantChip />
            <span className={`chip ${saveError ? "off" : "ok"}`} data-testid="saved-chip" data-saved={savedAt ?? ""}><span className="dot" />{saveError ? `Not saved: ${saveError}` : savedAt ? `Saved on device ${prettyTime(savedAt)}` : "Offline ready"}</span>
            {ws && <span className="chip">Data as of {prettyTime(ws.updatedAt)}</span>}
          </>);
  const statusWarn = !online || !!saveError || (!!server.link?.linked && queued > 0);
  const liquidity = ws ? snapshot(ws.accounts, ws.transactions.filter((t) => t.date <= today), ws.currency).netLiquidityMinor : 0;

  return (
    <>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to content</a>
      <div className="app">
        <aside className="sidebar" aria-label="Sidebar">
          <div className="brand"><Logo /><div><b>NORTH</b><small>Personal Command Center</small></div></div>
          {r1 ? <Nav1 where="side" tab={tab} open={openTab} onMore={() => setMore(true)} /> : nav("side")}
          {pinned.length > 0 && <><span className="sub">Pinned modules</span>
            {pinned.map((m) => <a key={m.id} href="#/today" className="navlink" onClick={(e) => { e.preventDefault(); goto("today"); setFocusId(m.id); }}>{m.name}</a>)}</>}
          {ws && <button type="button" className="btn ghost" style={{ justifyContent: "flex-start", marginTop: 8 }} onClick={() => setQuick(true)}><Icon.plus />Quick add</button>}
          {!r1 && <InstallButton className="btn ghost" />}
          <p className="foot">Know where you’re headed.<br /><span className="mono">v {__NORTH_BUILD__}</span></p>
        </aside>

        <div className="main">
          {r1 ? <header className="topbar topbar-r1">
            <div className="ctx">
              <small>{ws && <><strong data-testid="workspace-name" style={{ color: "var(--text)" }}>{ws.name ?? "My workspace"}</strong> · </>}{prettyDate(today, true)}{ws?.demo ? " · Demo data (synthetic)" : ""}</small>
              <h1>{title} {phase === "ready" && <StatusDot warn={statusWarn} label={statusWarn ? "needs a look" : "all good"}>{chips}</StatusDot>}</h1>
            </div>
            <button type="button" className="btn icon" onClick={() => setPalette(true)} aria-label="Search and commands (Ctrl K)"><Icon.search /></button>
            {ws && <button type="button" className="btn primary desk-only" onClick={() => setQuick(true)} aria-label="Quick add"><Icon.plus />Quick add</button>}
            <button type="button" className="btn icon" data-testid="menu-btn" onClick={() => setMenu(true)} aria-label="Menu: devices, lock, install, theme"><MenuIcon /></button>
          </header> : <header className="topbar">
            <div className="ctx">
              <small>{ws && <><strong data-testid="workspace-name" style={{ color: "var(--text)" }}>{ws.name ?? "My workspace"}</strong> · </>}{prettyDate(today, true)}{ws?.demo ? " · Demo data (synthetic)" : ""}</small>
              <h1>{TITLES[route]}</h1>
            </div>
            <button type="button" className="btn" onClick={() => setPalette(true)} aria-label="Search and commands (Ctrl K)"><Icon.search /><span className="desk-only">Search</span> <span className="kbd desk-only">Ctrl K</span></button>
            {ws && <button type="button" className="btn primary desk-only" onClick={() => setQuick(true)} aria-label="Quick add"><Icon.plus />Quick add</button>}
            {phase === "ready" && ws?.demo && <button type="button" className="btn" onClick={() => setLeaveDemo(true)}>Leave demo</button>}
            {phase === "ready" && ws && <DevicesButton ws={ws} />}
            {phase === "ready" && <button type="button" className="btn" onClick={lock} aria-label="Lock NORTH on this device">Lock</button>}
            <span className="mobile-only"><InstallButton /></span>
            <button type="button" className="btn icon" onClick={toggleTheme} aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}>{theme === "dark" ? <Icon.sun /> : <Icon.moon />}</button>
          </header>}

          {!r1 && <div className={`status${route === "plan" ? " plan-hide" : ""}`} data-testid="status-strip" role="status" aria-live="polite">{chips}</div>}
          {r1 && statusWarn && <div className="status" data-testid="status-strip" role="status" aria-live="polite">{chips}</div>}

          <UpdateBanner />
          {notice && <p role="alert" className="card callout danger">{notice}</p>}
          {phase === "ready" && ws && <SyncBanner ws={ws} />}
          {pair.message && <p role="status" className={`card callout ${pair.state === "error" ? "danger" : ""}`} data-testid="pair-status">{pair.message}</p>}
          {ws && route !== "plan" && <p className="mobile-summary small muted">Net liquidity <strong className="num" style={{ color: "var(--text)" }}>{usd0(liquidity)}</strong></p>}

          <main id="main" tabIndex={-1} style={{ outline: "none" }}>
            {phase === "loading" ? <p className="muted">Opening your workspace…</p>
              : phase === "setup" ? <Onboarding />
              : phase === "locked" ? <Unlock />
              : !ws ? <StartChoice onStart={(demo) => dispatch({ type: "init", demo })} />
              : route === "today" ? <Today ws={ws} today={today} onQuickAdd={() => setQuick(true)} go={goto} focusId={focusId} r1={r1} />
              : route === "goals" ? (r1 ? <Archive ws={ws} today={today} route="goals" go={goto}><Goals ws={ws} today={today} /></Archive> : <Goals ws={ws} today={today} />)
              : route === "mygoals" ? <GoalsTab ws={ws} today={today} onToday={() => openTab("today")} />
              : route === "plan" ? <Plan ws={ws} today={today} focusId={focusId} r1={r1} />
              : route === "forecast" ? (r1 ? <Archive ws={ws} today={today} route="forecast" go={goto}><Forecast ws={ws} today={today} /></Archive> : <Forecast ws={ws} today={today} />)
              : <>{r1 ? <><TourCard onOpen={() => setTourList(true)} /><SafetyCard /></> : <NewLayoutCard />}<Settings ws={ws} go={goto} theme={theme} toggleTheme={toggleTheme} /></>}
          </main>
          {phase === "ready" && ws && <EmailFollowUp ws={ws} today={today} go={goto} />}
        </div>
        {/* Slice 103: inside the frame, so on iPhone the bar sits under the scrolling content. */}
        {r1 ? <Nav1 where="bottom" tab={tab} open={openTab} onMore={() => setMore(true)} /> : nav("bottom")}
        {ws && route !== "plan" && <button type="button" className="btn primary fab" aria-label="Quick add" onClick={() => setQuick(true)}><Icon.plus /></button>}
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} go={goto} openQuickAdd={() => setQuick(true)} toggleTheme={toggleTheme} onFocusRecord={setFocusId} />
      {ws && <QuickAdd open={quick} onClose={() => setQuick(false)} />}
      <ReceiptDialog receipt={receipt} onClose={clearReceipt} />
      {r1 && <MoreSheet open={more} onClose={() => setMore(false)} go={openTab} onTour={phase === "ready" ? () => setTourList(true) : undefined} />}
      {r1 && phase === "ready" && <TourList open={tourList} onClose={() => setTourList(false)} onPlay={playTour} />}
      {r1 && <TourPlayer run={tourRun} go={tourGo} onExit={exitTour} onAll={() => setTourList(true)} />}
      {r1 && <MenuSheet onTour={phase === "ready" ? () => setTourList(true) : undefined} onArchive={() => openTab("goals")} open={menu} onClose={() => setMenu(false)} ws={phase === "ready" ? ws : null} demo={phase === "ready" && !!ws?.demo && !tour.active} theme={theme} toggleTheme={toggleTheme} lock={phase === "ready" ? lock : null} leaveDemo={() => setLeaveDemo(true)} />}
      <Modal open={leaveDemo} onClose={() => setLeaveDemo(false)} title="Leave the demo?">
        <p>The synthetic demo data is removed and you start with an empty workspace of your own. Your passphrase stays the same.</p>
        <div className="controls">
          <button className="btn primary" type="button" onClick={() => { dispatch({ type: "init", demo: false }); setLeaveDemo(false); goto("today"); }}>Start my own workspace</button>
          <button className="btn" type="button" onClick={() => setLeaveDemo(false)}>Keep exploring</button>
        </div>
      </Modal>
    </>
  );
}

function Onboarding() {
  const { createVault } = useStore();
  const [pass, setPass] = useState(""), [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const joining = !!pendingPair();
  const start = async (demo: boolean, fromPackage = false) => {
    if (pass !== again) { setError("The two passphrases do not match."); return; }
    setBusy(true);
    const err = await createVault(pass, demo);
    setError(err); setBusy(false);
    if (err) return;
    // Slice 155: "Start from a data package" opens Settings → Data storage with the import dialog.
    if (fromPackage) { sessionStorage.setItem(IMPORT_FLAG, "1"); location.hash = "/settings"; return; }
    location.hash = "/today";                          // a fresh start always opens on Today
  };
  return (
    <section className="onboard" aria-labelledby="welcome">
      <div className="hero" style={{ gridTemplateColumns: "1fr" }}>
        <div>
          <span className="kicker">Welcome</span>
          <h2 id="welcome">NORTH — know where you’re headed.</h2>
          <p className="muted">A private command center for money, travel and plans. Everything is encrypted on this device with your passphrase; sync and AI stay off until you turn them on.</p>
        </div>
      </div>
      {joining && <p className="card callout" data-testid="pair-welcome"><strong>Adding this device to NORTH.</strong> Choose a passphrase for this device, then tap <strong>Add this device</strong>. Your data from your phone arrives right after.</p>}
      <form className="card grid" aria-label="Create local passphrase" onSubmit={(e) => { e.preventDefault(); void start(!joining); }}>
        <label className="field">Local passphrase<input type="password" autoComplete="new-password" minLength={10} value={pass} onChange={(e) => setPass(e.target.value)} /></label>
        <label className="field">Repeat passphrase<input type="password" autoComplete="new-password" minLength={10} value={again} onChange={(e) => setAgain(e.target.value)} /></label>
        <p className="small muted">At least 10 characters. It never leaves this device and cannot be recovered — keep an encrypted export once backups arrive.</p>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="actions controls">
          {joining ? <button className="btn primary" type="submit" disabled={busy}>Add this device</button> : <>
          <button className="btn primary" type="submit" disabled={busy}>Explore with synthetic demo data</button>
          <button className="btn" type="button" disabled={busy} onClick={() => void start(false)}>Start an empty workspace</button>
          <button className="btn" type="button" disabled={busy} data-testid="onboard-import" onClick={() => void start(false, true)}>Start from a data package</button></>}
        </div>
      </form>
      <p className="small muted">The demo uses invented names and amounts generated from today’s date. Clear it any time in Settings → Data &amp; privacy.</p>
    </section>
  );
}

function Unlock() {
  const { unlock, wipeLocal } = useStore();
  const [pass, setPass] = useState("");
  const [over, setOver] = useState(false), [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  return (
    <section className="onboard" aria-labelledby="locked-h">
      <form className="card grid" aria-label="Unlock NORTH" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(await unlock(pass)); setBusy(false); setPass(""); }}>
        <div className="brand" style={{ padding: 0 }}><Logo /><div><h2 id="locked-h">NORTH is locked</h2><small>Your workspace is encrypted on this device.</small></div></div>
        <label className="field">Local passphrase<input type="password" autoComplete="current-password" autoFocus value={pass} onChange={(e) => setPass(e.target.value)} /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="btn primary" type="submit" disabled={busy}>{busy ? "Unlocking…" : "Unlock"}</button>
      </form>
      <div className="card grid" style={{ gap: 8 }}>
        <p className="small muted">Forgot the passphrase, or want a different one? NORTH has one owner per device, and the passphrase cannot be recovered. Starting over erases everything stored on this device; restore an encrypted backup afterwards if you have one.</p>
        <button className="btn ghost danger" type="button" onClick={() => setOver(true)}>Start over on this device</button>
      </div>
      <Modal open={over} onClose={() => { setOver(false); setTyped(""); }} title="Start over on this device?">
        <p>This erases the encrypted NORTH workspace on this device, <strong>including all your plans</strong>, and returns to first-time setup. It cannot be undone. Backups you saved elsewhere are not affected. If you only forgot the passphrase, try it again first — on iPhone the Home Screen app and Safari keep separate workspaces, each with its own passphrase.</p>
        <label className="field">Type DELETE to confirm<input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" /></label>
        <button className="btn danger" type="button" disabled={typed !== "DELETE"} onClick={() => { setOver(false); setTyped(""); void wipeLocal(); }}>Erase and start over</button>
      </Modal>
    </section>
  );
}

function StartChoice({ onStart }: { onStart: (demo: boolean) => void }) {
  return (
    <section className="onboard"><div className="actions controls">
      <button className="btn primary" type="button" onClick={() => onStart(true)}>Explore with synthetic demo data</button>
      <button className="btn" type="button" onClick={() => onStart(false)}>Start an empty workspace</button>
    </div></section>
  );
}
