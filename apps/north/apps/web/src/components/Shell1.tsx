import { useState, type ReactElement, type ReactNode } from "react";
import type { Workspace } from "@north/test-fixtures";
import type { Route } from "../route.ts";
import { setLayout } from "../layout.ts";
import { Icon, Modal } from "./ui.tsx";
import { InstallButton } from "../install.tsx";
import { DevicesButton } from "./SyncPrompt.tsx";

/**
 * Slice 104: the Release 1 shell. The phone bar has exactly five slots and never scrolls: Today, Timeline,
 * Money, Goals, More (slice 121: Goals took Trips' slot). More holds Trips, Settings, Data and Archive. The computer sidebar lists every tab. Header
 * buttons fold into one ⋯ menu, and the status chips sit behind the dot next to the title.
 */
export type Tab = "today" | "timeline" | "money" | "mygoals" | "trips" | "settings" | "data" | "archive";
export type PlanMode = "timeline" | "windows" | "trips";

const S = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
const I = {
  timeline: () => <svg {...S}><path d="M3 17l5-5 4 3 8-8" /><path d="M3 21h18" /></svg>,
  money: () => <svg {...S}><rect x="2.5" y="6" width="19" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /></svg>,
  trips: () => <svg {...S}><path d="M2 16l20-8-4 10-5-3-3 4v-5z" /></svg>,
  goals: () => <svg {...S}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.2" /></svg>,
  more: () => <svg {...S}><path d="M4 6h16M4 12h16M4 18h16" /></svg>,
  data: () => <svg {...S}><ellipse cx="12" cy="5.5" rx="8" ry="3" /><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></svg>,
  archive: () => <svg {...S}><rect x="3" y="4" width="18" height="5" rx="1" /><path d="M5 9v10h14V9M10 13h4" /></svg>,
  tour: () => <svg {...S}><circle cx="12" cy="12" r="9" /><path d="M15.5 8.5l-2 5-5 2 2-5z" /></svg>,
  dots: () => <svg {...S}><circle cx="5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="19" cy="12" r="1.4" /></svg>,
};

export const TAB_TITLE: Record<Tab, string> = { today: "Today", timeline: "Timeline", money: "Money", mygoals: "Goals", trips: "Trips", settings: "Settings", data: "Data", archive: "Archive" };
const BAR: Array<[Tab | "more", string, () => ReactElement]> = [["today", "Today", Icon.plan], ["timeline", "Timeline", I.timeline], ["money", "Money", I.money], ["mygoals", "Goals", I.goals], ["more", "More", I.more]];
const SIDE: Array<[Tab, string, () => ReactElement]> = [["today", "Today", Icon.plan], ["timeline", "Timeline", I.timeline], ["money", "Money", I.money], ["mygoals", "Goals", I.goals], ["trips", "Trips", I.trips], ["settings", "Settings", Icon.settings], ["data", "Data", I.data]];

/** Which tab a route (and Plan's mode) belongs to. */
export function tabOf(route: Route, mode: PlanMode, settingsTab: "settings" | "data"): Tab {
  if (route === "plan") return mode === "windows" ? "today" : mode;
  if (route === "today") return "money";
  if (route === "settings") return settingsTab;
  if (route === "mygoals") return "mygoals";
  return "archive";
}

export function Nav1({ where, tab, open, onMore }: { where: "side" | "bottom"; tab: Tab; open: (t: Tab) => void; onMore: () => void }) {
  if (where === "side") return (
    <nav aria-label="Primary" data-testid="nav-r1">
      {SIDE.map(([t, label, Ic]) => (
        <a key={t} href={`#/${t}`} className="navlink" aria-current={tab === t ? "page" : undefined} onClick={(e) => { e.preventDefault(); open(t); }}><Ic />{label}</a>))}
      <span className="sub">Archive</span>
      <a href="#/goals" className="navlink" aria-current={tab === "archive" ? "page" : undefined} onClick={(e) => { e.preventDefault(); open("archive"); }}><I.archive />Goals and Forecast</a>
    </nav>);
  const inMore = tab === "settings" || tab === "data" || tab === "archive" || tab === "trips";
  return (
    <nav aria-label="Primary" className="bottomnav bar5" data-testid="bar-r1">
      {BAR.map(([t, label, Ic]) => (
        <a key={t} href={`#/${t}`} className="navlink" aria-current={(t === "more" ? inMore : tab === t) ? "page" : undefined}
          onClick={(e) => { e.preventDefault(); if (t === "more") onMore(); else open(t); }}><Ic />{label}</a>))}
    </nav>);
}

function Tile({ icon, title, note, onClick, testId }: { icon: ReactNode; title: string; note: string; onClick: () => void; testId: string }) {
  return <button type="button" className="tile" data-testid={testId} onClick={onClick}><span className="tile-i">{icon}</span><b>{title}</b><span className="small muted">{note}</span></button>;
}

export function MoreSheet({ open, onClose, go, onTour }: { open: boolean; onClose: () => void; go: (t: Tab | "goals" | "forecast") => void; onTour?: () => void }) {
  const pick = (t: Tab | "goals" | "forecast") => { onClose(); go(t); };
  return (
    <Modal open={open} onClose={onClose} title="More" className="sheet-dlg">
      <div className="tiles" data-testid="more-sheet">
        <Tile testId="more-trips" icon={<I.trips />} title="Trips" note="Trips, places and Schengen days" onClick={() => pick("trips")} />
        <Tile testId="more-settings" icon={<Icon.settings />} title="Settings" note="Email, alerts, keys, time zones" onClick={() => pick("settings")} />
        <Tile testId="more-data" icon={<I.data />} title="Data" note="Backup, restore, what's stored" onClick={() => pick("data")} />
        <Tile testId="more-goals" icon={<I.archive />} title="Goals (archive)" note="Archive · read-only" onClick={() => pick("goals")} />
        <Tile testId="more-forecast" icon={<I.archive />} title="Forecast" note="Archive · read-only" onClick={() => pick("forecast")} />
        {onTour && <Tile testId="more-tour" icon={<I.tour />} title="Show me around" note="Short demos on a sample day" onClick={() => { onClose(); onTour(); }} />}
      </div>
      <ClassicSwitch />
    </Modal>
  );
}

/** One tap back to the layout before Release 1. No data changes. */
export function ClassicSwitch() {
  return (
    <div className="card small classic-switch" data-testid="classic-switch">
      <div><b>Don't like the new layout?</b><br /><span className="muted">Go back to the classic layout on this device. Your data stays exactly as it is, and you can switch again anytime.</span></div>
      <button type="button" className="btn" onClick={() => setLayout("classic")}>Use classic layout</button>
    </div>
  );
}

export function MenuSheet({ open, onClose, ws, demo, theme, toggleTheme, lock, leaveDemo, onArchive, onTour }: {
  onArchive?: () => void; onTour?: () => void; open: boolean; onClose: () => void; ws: Workspace | null; demo: boolean; theme: "dark" | "light"; toggleTheme: () => void; lock: (() => void) | null; leaveDemo: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Menu" className="sheet-dlg">
      <div className="menu-list" data-testid="menu-sheet">
        {onTour && <button type="button" className="btn primary" data-testid="menu-tour" onClick={() => { onClose(); onTour(); }}><I.tour />Show me around</button>}
        {ws && <DevicesButton ws={ws} />}
        {ws && onArchive && <button type="button" className="btn" data-testid="menu-archive" onClick={() => { onClose(); onArchive(); }}><I.archive />Archive · Goals and Forecast, read-only</button>}
        {lock && <button type="button" className="btn" onClick={() => { onClose(); lock(); }} aria-label="Lock NORTH on this device">Lock</button>}
        <InstallButton className="btn" />
        <button type="button" className="btn" onClick={toggleTheme}>{theme === "dark" ? <Icon.sun /> : <Icon.moon />}{theme === "dark" ? "Light theme" : "Dark theme"}</button>
        {demo && <button type="button" className="btn" onClick={() => { onClose(); leaveDemo(); }}>Leave demo</button>}
      </div>
      <ClassicSwitch />
    </Modal>
  );
}

/** The dot beside the title: green when all is well, amber when something needs a look. Tap for the chips. */
export function StatusDot({ warn, label, children }: { warn: boolean; label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (<>
    <button type="button" className={`status-dot ${warn ? "warn" : "ok"}`} data-testid="status-dot" aria-label={`Status: ${label}. Show details`} onClick={() => setOpen(true)}><span className="dot" /></button>
    <Modal open={open} onClose={() => setOpen(false)} title="Status" className="sheet-dlg">
      <div className="status status-sheet" data-testid="status-sheet" role="status">{children}</div>
    </Modal>
  </>);
}

/** In the classic layout, Settings offers the way back to Release 1. */
export function NewLayoutCard() {
  return (
    <section className="card small classic-switch" data-testid="new-layout-card">
      <div><b>Classic layout</b><br /><span className="muted">You're using the layout from before Release 1 on this device. Your data is the same in both.</span></div>
      <button type="button" className="btn" onClick={() => setLayout("r1")}>Use the new layout</button>
    </section>
  );
}

export const MenuIcon = I.dots;
