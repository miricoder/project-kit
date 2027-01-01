/**
 * Slice 109: "Show me around". Short demos, each a few steps that light up one part of the app on the sample day.
 *
 * KEEPING IT CURRENT (rule for every slice, ADR-0019 am. 69): a feature isn't done until it has a step here.
 *  - tests/e2e/tour109.e2e.test.ts plays every step of every demo on phone and desktop and fails if a step's part of
 *    the screen is missing, so a change that moves or renames something breaks the build until the step is fixed;
 *  - tests/web/tour109.test.ts fails when docs/backlog.md has a slice newer than the last "What's new" entry below,
 *    so every new slice must add its line (and its step) before it can be finished.
 */
export type TourGo = "today" | "timeline" | "money" | "mygoals" | "trips" | "settings" | "data" | "archive" | "forecast";
export interface TourStep { id: string; title: string; body: string; go: TourGo; target: string[] }
export interface TourDemo { id: string; title: string; blurb: string; steps: TourStep[] }

const tid = (...ids: string[]) => ids.map((i) => `[data-testid="${i}"]`);

/** Newest first. `slice` is the backlog slice; each entry is also a step of the "What's new" demo. */
export const WHATS_NEW: Array<{ slice: number; title: string; body: string; go: TourGo; target: string[] }> = [
  { slice: 159, title: "Time in plain words", body: "The time dashboard starts with one sentence: free time left, what it is worth at your hour, and time worked. Those dollars are not money to spend. Focus hours replace EH; the Today tile is Plans left.", go: "today", target: tid("tc-bar", "view-windows") },
  { slice: 158, title: "Your time dashboard", body: "Tap the time bar for the dashboard: time wealth and its dollar value, your hourly rate, time spent today, a productivity gauge, spent vs budgeted bars, the week's heatmap, a 30-day forecast and ROI cards for recent plans.", go: "today", target: tid("tc-bar", "view-windows") },
  { slice: 157, title: "Timeline with time currency", body: "Timeline shows each window with its time and cost, plans with their kind and cost, and + Plan, + Break, + Focus session. Beside it (below on a phone): hours left, time value left, productivity, Complete now and Pause day.", go: "today", target: tid("layout-timeline", "view-windows") },
  { slice: 156, title: "One card for the window", body: "Plan opens with the window in focus as one card: a ring of done, its time, time planned, plans with status and cost, and Complete, Pause, Start, Add Cost, Reschedule, More. Select several to edit them beside it.", go: "today", target: tid("plan-card", "view-windows") },
  { slice: 155, title: "Bring your data back", body: "Import a data package in Data storage (or Start from a data package on first launch): choose the zip, type its password, see what is new or different, merge or replace, and Undo if you change your mind.", go: "settings", target: tid("imp-open", "view-settings") },
  { slice: 154, title: "Kill the data", body: "Data storage has Kill the data: export Markdown, CSV and HTML locked with your password, save or email them, then wipe this device and your server. Each node can also wipe just itself after a mini export.", go: "settings", target: tid("kill-open", "view-settings") },
  { slice: 153, title: "Where your data lives", body: "Settings opens with Data storage: this device, your server, other devices and backups around your workspace, each Synced, Pending or Not connected. Tap one to sync, back up or disconnect. Every action is logged.", go: "settings", target: tid("data-graph", "view-settings") },
  { slice: 152, title: "A dense timeline", body: "Today has Cards or Timeline. Timeline fits each window in one line with its plans as small chips coloured by kind of time, plus hour marks. Tap ✓ or ▶ on a chip; tap a window to fold it.", go: "today", target: tid("layout-timeline", "view-windows") },
];

/**
 * The demos of docs/release-1/plan.md, Revision 4, as far as the app has them today. Demo 2 (lever and math check)
 * joins when its slice is built; a later slice adds its steps to the demo it belongs to.
 */
export const DEMOS: TourDemo[] = [
  { id: "day", title: "Plan a day", blurb: "A window, its plans, action items and costs", steps: [
    { id: "day-crumbs", go: "today", title: "Which day you're on", body: "Year › Month › Week › Day. Tap a level to zoom out.", target: tid("crumbs", "level-title") },
    { id: "day-glance", go: "today", title: "Today at a glance", body: "Time left, money left, today's 1% and the next window. Tap Time left or Money left for every figure, + Expense and the limit; Next goes to that window.", target: tid("glance-row", "day-summary") },
    { id: "day-goals", go: "today", title: "1% today", body: "Goals met today and the minutes to go. Tap it for each goal: ▶ Do it now starts it; Plan it puts it in your next free slot. Manage goals adds and edits them.", target: tid("glance-one", "goal-strip") },
    { id: "day-window", go: "today", title: "A window", body: "A block of time with plans in it. Tap its name to change the times, plans and what success looks like.", target: ['[data-testid="window-row"][data-title="Build portfolio site"]', ...tid("window-row")] },
    { id: "day-plan", go: "today", title: "Plans in the window", body: "Tick a plan when it's done. Drag ⋮⋮ to reorder. Try ticking “Write the about page”: it's the sample, not yours.", target: ['[data-plan-id="tour-p4"]', "[data-plan-id]"] },
    { id: "day-actions", go: "today", title: "Action items", body: "Small to-dos inside a plan, like “Ask for two photos”. 📝 opens them.", target: tid("row-actions", "win-actions") },
    { id: "day-cost", go: "today", title: "What a plan cost", body: "$ adds what you spent or will spend. It counts in the day's total and the daily limit.", target: tid("row-cost") },
    { id: "day-rest", go: "today", title: "A rest from your time bank", body: "Time you earned by finishing early. Add what you spent in it, and say how it went.", target: tid("rest-status", "rest-manage") },
  ] },
  { id: "do", title: "Do it and look back", blurb: "Clock in, complete, your time bank and the story", steps: [
    { id: "do-clock", go: "today", title: "Clock in", body: "Clock in when you start a plan; ✓ Complete when it's done. NORTH compares it with the time you planned.", target: tid("row-clock-in", "plan-clock-in", "plan-complete") },
    { id: "do-bank", go: "today", title: "Your time bank", body: "Minutes you earned by finishing early, and what's left. ⓘ shows how each number is worked out.", target: tid("wallet") },
    { id: "do-closed", go: "today", title: "Closed windows", body: "Finished windows move here with their score. Show plans opens what was in them.", target: tid("windows-closed") },
    { id: "do-story", go: "timeline", title: "Look back", body: "Timeline tells your time and money as a story: what you earned, what you lost and why.", target: tid("story-river", "view-timeline") },
  ] },
  { id: "past", title: "Review past days", blurb: "Step back to any day", steps: [
    { id: "past-arrows", go: "today", title: "Other days", body: "‹ and › step a day at a time, past days included. Each shows its windows, plans, costs and action items as they were.", target: ['[aria-label="Previous day"]', ...tid("crumbs")] },
    { id: "past-crumbs", go: "today", title: "Weeks and months", body: "Tap Week or Month in the breadcrumbs to see the whole period, then a day to open it.", target: tid("crumbs") },
  ] },
  { id: "money", title: "Money and budgets", blurb: "Daily limit, where it went, what you have", steps: [
    { id: "money-limit", go: "today", title: "Daily limit", body: "Money left is your daily limit less what you spent. Every cost on a plan or a rest counts. Tap Money left, then ✎, to change the limit.", target: tid("glance-money", "budget-limit-open", "day-summary") },
    { id: "money-story", go: "money", title: "Today, this month, this year", body: "Pick a span: what was spent against the limit or plan, what is coming and what you have, with the formula.", target: tid("money-view", "money-story", "hero-story") },
    { id: "money-where", go: "money", title: "Where it went", body: "Tap a kind (Food, Shopping…) to see each cost: what it was, its plan or window, and when. Store run items show 🛒.", target: tid("mv-where", "money-goals") },
    { id: "money-add", go: "money", title: "Add an expense, see records", body: "+ Add expense counts in today's limit. Records holds transactions, bills, accounts and imports.", target: tid("mv-add", "money-add", "money-hub") },
  ] },
  { id: "sync", title: "Sync and devices", blurb: "Status, devices and the assistant", steps: [
    { id: "sync-status", go: "today", title: "Status", body: "The dot by the title: green when saved and in sync. Tap it for details.", target: tid("status-dot") },
    { id: "sync-devices", go: "today", title: "Devices", body: "⋯ → Devices adds your phone or computer with a pairing link.", target: tid("menu-btn") },
    { id: "sync-cloud", go: "settings", title: "Sync, devices and Claude", body: "NORTH's server sends window alerts and lets Claude read your plans to suggest windows. Never your finances.", target: tid("cloud-card") },
  ] },
  { id: "ahead", title: "Plan ahead and email", blurb: "Plan the coming days, email your windows", steps: [
    { id: "ahead-plan", go: "today", title: "Plan ahead", body: "Lay out windows for the coming days in one go.", target: tid("plan-ahead-open") },
    { id: "ahead-email", go: "today", title: "Email windows", body: "Send your windows to your inbox, now or on a schedule, and restore them from the email.", target: tid("email-windows-open") },
  ] },
  { id: "data", title: "Your data", blurb: "Where it lives, backups and the safety copy", steps: [
    { id: "data-privacy", go: "data", title: "Data and privacy", body: "Everything is encrypted on this device. Back up, restore and see what is stored.", target: tid("privacy-card") },
    { id: "data-safety", go: "settings", title: "Safety copy", body: "A copy of your data from before Release 1. Restore it, and undo the restore, in one tap.", target: tid("safety-card") },
  ] },
  { id: "way", title: "Find your way", blurb: "Tabs, the ⋯ menu, search, Settings, Trips and the Archive", steps: [
    { id: "way-tabs", go: "today", title: "Tabs", body: "Today, Timeline, Money and Trips are one tap away. More holds Settings, Data, the Archive and this walkthrough.", target: tid("bar-r1", "nav-r1") },
    { id: "way-menu", go: "today", title: "The ⋯ menu", body: "Devices, Lock, Install, theme, the Archive, Show me around and the switch to the classic layout.", target: tid("menu-btn") },
    { id: "way-search", go: "today", title: "Search", body: "Find any plan, window or page, or run a command. Ctrl K on a computer.", target: ['[aria-label="Search and commands (Ctrl K)"]'] },
    { id: "way-settings", go: "settings", title: "Settings", body: "Your name, the look, email, alerts, keys and the layout.", target: tid("appearance-card", "view-settings") },
    { id: "way-trips", go: "trips", title: "Trips", body: "Flights and stays with their costs, and how many Schengen days you have left.", target: tid("plan-trips") },
    { id: "way-archive", go: "archive", title: "Archive", body: "Goals and Forecast as they were, to look at and export. Nothing in it was removed.", target: tid("archive-banner") },
  ] },
];

/** All demos, with "What's new" built from the entries above. */
export function allDemos(): TourDemo[] {
  return [...DEMOS, { id: "new", title: "What's new", blurb: `The latest changes, newest first (to slice ${WHATS_NEW[0]!.slice})`,
    steps: WHATS_NEW.map((w) => ({ id: `new-${w.slice}`, go: w.go, title: `${w.title} · slice ${w.slice}`, body: w.body, target: w.target })) }];
}
