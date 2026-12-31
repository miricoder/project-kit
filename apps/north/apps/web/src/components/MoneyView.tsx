/**
 * Slice 140 (PBI 44): the redesigned Money tab. One switch (Today · This month · This year), then the same four
 * blocks for the chosen span: how much was spent, where it went (tap a row for its lines), what is coming,
 * and what you have. Records (transactions, bills, accounts, import) sit behind one button.
 * Slice 149: the Money home (net worth, found income, income rates, cards, what-if, where it goes) sits on top;
 * the "Previous Money view" link is gone (a device already on it still has its way back).
 */
import { useEffect, useMemo, useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import { BILL_REPEATS, balanceAsOf, limitFor, setDayLimit, moneyCalm, moneyView, repeatRule, withWindowCosts, type MoneySpan, type MoneyView as MV } from "@north/domain";
import { useStore } from "../store.tsx";
import { moneyInput } from "../derive.ts";
import { usd, usd0 } from "../fmt.ts";
import { prettyDate } from "../time.ts";
import { ExpenseSheet, LimitSheet, lineTime } from "./DaySummary.tsx";
import { MoneyHub } from "../views/Money.tsx";
import { MoneyHome } from "./MoneyHome.tsx";
import { MoneyTop } from "./MoneyTop.tsx";
import { moneyPending } from "../moneyNav.ts";

const SPANS: Array<[MoneySpan, string]> = [["day", "Today"], ["month", "This month"], ["year", "This year"]];
const SPAN_KEY = "north.money.span";
// Slice 145 rollback: the three lines on top can be hidden on this device; nothing is stored differently.
const TOP_KEY = "north.money.top";
const readTop = (): boolean => { try { return localStorage.getItem(TOP_KEY) !== "hidden"; } catch { return true; } };
const readSpan = (): MoneySpan => { try { const v = localStorage.getItem(SPAN_KEY); return v === "month" || v === "year" ? v : "day"; } catch { return "day"; } };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthLong = (iso: string) => new Date(`${iso.slice(0, 7)}-15T12:00:00`).toLocaleString("en-US", { month: "long" });
const short = (iso: string) => prettyDate(iso, false);

export function MoneyView({ ws, today, story, focusId, onQuickAdd }: { ws: Workspace; today: string; story: { checking: number; cash: number; debt: number }; focusId: string | null; onQuickAdd: () => void }) {
  const { dispatch } = useStore();
  const [span, setSpanState] = useState<MoneySpan>(readSpan);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [limiting, setLimiting] = useState(false);
  const [records, setRecords] = useState(() => !!focusId || moneyPending());
  const [msg, setMsg] = useState("");
  const [showTop, setShowTopState] = useState(readTop);
  const setShowTop = (on: boolean) => { setShowTopState(on); try { localStorage.setItem(TOP_KEY, on ? "shown" : "hidden"); } catch { /* per device */ } };
  const setSpan = (s: MoneySpan) => { setSpanState(s); setOpen(null); try { localStorage.setItem(SPAN_KEY, s); } catch { /* per device */ } };
  // A link that opens a record tab (e.g. "Import a file") opens Records.
  useEffect(() => { const show = () => setRecords(true); addEventListener("north-money", show); return () => removeEventListener("north-money", show); }, []);
  const input = useMemo(() => moneyInput(ws, today), [ws, today]);
  const items = useMemo(() => withWindowCosts(ws.planItems ?? [], ws.windows, ws.dayCosts), [ws.planItems, ws.windows, ws.dayCosts]);
  const v = useMemo(() => moneyView({ input, items, windows: ws.windows ?? [], limit: ws.dayBudget, span }), [input, items, ws.windows, ws.dayBudget, span]);
  // Slice 145: the three lines on top always answer for today, whatever span is picked below.
  const day = useMemo(() => (span === "day" ? v : moneyView({ input, items, windows: ws.windows ?? [], limit: ws.dayBudget, span: "day" })), [span, v, input, items, ws.windows, ws.dayBudget]);
  const month = useMemo(() => (span === "month" ? v : moneyView({ input, items, windows: ws.windows ?? [], limit: ws.dayBudget, span: "month" })), [span, v, input, items, ws.windows, ws.dayBudget]);
  const calm = useMemo(() => moneyCalm({ input, accounts: ws.accounts, payments: ws.cardPayments ?? [], limit: ws.dayBudget }), [input, ws.accounts, ws.cardPayments, ws.dayBudget]);

  return (
    <section className="card mv" aria-labelledby="mv-h" data-testid="money-view">
      <h2 id="mv-h" className="sr-only">Money</h2>
      <MoneyHome ws={ws} today={today} month={month} />
      {showTop && <MoneyTop ws={ws} today={today} day={day} calm={calm} onLimit={() => setLimiting(true)} />}
      <div className="seg mv-seg" role="group" aria-label="Show money for">
        {SPANS.map(([k, label]) => <button key={k} type="button" aria-pressed={span === k} data-testid={`mv-span-${k}`} onClick={() => setSpan(k)}>{label}</button>)}
      </div>
      <Hero v={v} today={today} onLimit={() => setLimiting(true)} />
      {v.days && <DayStrip v={v} />}
      {v.months && <MonthBars v={v} />}
      <Where v={v} open={open} setOpen={setOpen} />
      {v.stillPlanned.length > 0 && <p className="small muted" data-testid="mv-still">Still planned today: <b className="num">{usd(v.stillPlanned.reduce((s, l) => s + l.amountMinor, 0))}</b> ({v.stillPlanned.map((l) => l.text).join(", ")})</p>}
      <Coming v={v} />
      <YouHave story={story} calm={calm} v={v} ws={ws} today={today} />
      <div className="controls mv-actions">
        <button className="btn primary" type="button" data-testid="mv-add" onClick={() => setAdding(true)}>+ Add expense</button>
        <button className="btn" type="button" aria-expanded={records} data-testid="mv-records" onClick={() => setRecords((r) => !r)}>Records: transactions, bills, accounts, import</button>
      </div>
      {msg && <p className="small" role="status" data-testid="mv-msg">{msg}</p>}
      <p className="small"><button className="btn ghost" type="button" data-testid="mv-top-toggle" onClick={() => setShowTop(!showTop)}>{showTop ? "Hide the 3 lines on top" : "Show the 3 lines on top"}</button></p>
      {records && <MoneyHub ws={ws} focusId={focusId} onQuickAdd={onQuickAdd} />}
      {limiting && <LimitSheet date={today} today={today} current={limitFor(ws.dayBudget, today)} onClose={() => setLimiting(false)}
        onSave={(minor, scope) => {
          dispatch({ type: "patch", patch: { dayBudget: setDayLimit(ws.dayBudget, today, minor, scope) } });
          setMsg(minor > 0 ? `Daily limit ${usd(minor)} ${scope === "day" ? "for today only" : "from today on"}.` : `No daily limit ${scope === "day" ? "today" : "from today on"}.`);
          setLimiting(false); }} />}
      {adding && <ExpenseSheet day={today} today={today} repeats onClose={() => setAdding(false)}
        onSave={(c, repeat) => {
          const again = repeat !== "once" ? ` It repeats ${BILL_REPEATS.find(([r]) => r === repeat)![1].toLowerCase()}, as a bill from the next due day.` : "";
          const patch: Partial<Workspace> = { dayCosts: [...(ws.dayCosts ?? []), c] };
          if (again) { const r = repeatRule({ name: c.text, amountMinor: c.amountMinor, day: today, repeat, id: `rule-${crypto.randomUUID().slice(0, 8)}`, accountId: ws.accounts.find((a) => a.kind === "checking")?.id ?? "chk" }); if (r) patch.rules = [...ws.rules, r]; }
          dispatch({ type: "patch", patch });
          setMsg(`${c.text} ${usd(c.amountMinor)} ${c.status === "spent" ? "spent" : "planned"} today. It counts in the daily limit.${again}`);
          setAdding(false); }} />}
    </section>
  );
}

function Hero({ v, today, onLimit }: { v: MV; today: string; onLimit: () => void }) {
  if (v.span === "day") {
    const of = v.ofMinor, over = v.overMinor ?? 0;
    const pct = of ? Math.min(100, (v.spentMinor / Math.max(of, v.spentMinor)) * 100) : 0;
    const limitPct = of && v.spentMinor > of ? (of / v.spentMinor) * 100 : 100;
    return (<div className="mv-hero" data-testid="mv-hero">
      <span className="kicker">Spent today</span>
      <p className="mv-big"><b className="num" data-testid="mv-spent">{usd(v.spentMinor)}</b>{of !== null && <span className="muted"> of {usd0(of)} limit</span>}</p>
      {of !== null && <div className="mv-bar" aria-hidden="true"><i className="ok" style={{ width: `${Math.min(pct, limitPct)}%` }} />{over > 0 && <i className="over" style={{ width: `${100 - limitPct}%` }} />}</div>}
      <p className="small muted" data-testid="mv-hero-note">{of === null ? "No daily limit set." : over > 0 ? `${usd(over)} over · tomorrow's limit stays ${usd0(of)}` : `${usd(-over)} left today`}{" "}
        <button type="button" className="btn ghost mv-limit" data-testid="mv-limit" onClick={onLimit}>{of === null ? "Set a daily limit" : "Change limit"}</button></p>
    </div>);
  }
  if (v.span === "month") {
    const day = Number(today.slice(8, 10)), days = v.days?.length ?? 30;
    const pct = v.ofMinor ? Math.min(100, (v.spentMinor / v.ofMinor) * 100) : 0;
    return (<div className="mv-hero" data-testid="mv-hero">
      <span className="kicker">Spent in {monthLong(today)}, day {day} of {days}</span>
      <p className="mv-big"><b className="num" data-testid="mv-spent">{usd0(v.spentMinor)}</b><span className="muted"> of {usd0(v.ofMinor ?? 0)} expected</span></p>
      <div className="mv-bar" aria-hidden="true"><i className="ok" style={{ width: `${pct}%` }} /><b className="mv-pace" style={{ left: `${(day / days) * 100}%` }} /></div>
      <p className="small muted" data-testid="mv-hero-note">Expected = spent so far + bills and plans still due{v.livingPerDayMinor ? ` + ${usd0(v.livingPerDayMinor)} a day to live on for the days left` : ""}. The mark shows how far into the month you are.</p>
    </div>);
  }
  const kept = v.keptMinor ?? 0;
  return (<div className="mv-hero" data-testid="mv-hero">
    <span className="kicker" data-testid="mv-year-kicker">{today.slice(0, 4)}{v.from > `${today.slice(0, 4)}-01-01` ? ` since ${prettyDate(v.from)}, your first record` : ""}: what you keep</span>
    <p className="mv-big"><b className={`num ${kept < 0 ? "bad" : ""}`} data-testid="mv-spent">{usd0(kept)}</b><span className="muted"> about {usd0(v.keptPerDayMinor ?? 0)} a day</span></p>
    <p className="small muted" data-testid="mv-hero-note">{usd0(v.incomeMinor ?? 0)} comes in, {usd0(v.ofMinor ?? 0)} goes out (spent so far {usd0(v.spentMinor)}, the rest expected).</p>
  </div>);
}

function DayStrip({ v }: { v: MV }) {
  const over = v.days!.filter((d) => d.state === "over").length, within = v.days!.filter((d) => d.state === "within").length;
  return (<div data-testid="mv-days">
    <div className="mv-days" role="img" aria-label={`${within} days within the daily limit, ${over} over`}>
      {v.days!.map((d) => <i key={d.date} className={d.state} title={`${short(d.date)}: ${d.state === "ahead" ? "ahead" : d.state === "over" ? "over the limit" : d.state === "within" ? "within the limit" : "no limit"}`} />)}
    </div>
    <p className="small muted" data-testid="mv-days-note">{v.days!.every((d) => d.state === "none" || d.state === "ahead") ? "No daily limit set, so days are not marked." : `${within} ${within === 1 ? "day" : "days"} within the daily limit · ${over} over`}</p>
  </div>);
}

function MonthBars({ v }: { v: MV }) {
  const max = Math.max(1, ...v.months!.map((m) => m.amountMinor));
  return (<div data-testid="mv-months">
    <div className="mv-months" role="img" aria-label="Spending by month: solid is past, lighter is expected">
      {v.months!.map((m, i) => <span key={m.key} className={m.kind} title={`${MONTHS[i]}: ${usd0(m.amountMinor)}`}><i style={{ height: `${(m.amountMinor / max) * 100}%` }} /><small>{MONTHS[i]![0]}</small></span>)}
    </div>
    <p className="small muted">Solid: past months · lighter: expected</p>
  </div>);
}

function Where({ v, open, setOpen }: { v: MV; open: string | null; setOpen: (k: string | null) => void }) {
  return (<div className="mv-block" data-testid="mv-where">
    <h3>{v.span === "year" ? "Where it goes this year" : "Where it went"}</h3>
    {v.kinds.length === 0 && <p className="small muted" data-testid="mv-where-empty">{v.span === "day" ? "Nothing spent today yet." : "Nothing in this span yet."}</p>}
    {v.kinds.map((k) => (<div key={k.key} className="mv-kind">
      <button type="button" className="mv-row" aria-expanded={open === k.key} data-testid="mv-kind" onClick={() => setOpen(open === k.key ? null : k.key)}>
        <span className="mv-row-top"><b>{k.label}</b><b className="num">{v.span === "day" ? usd(k.amountMinor) : usd0(k.amountMinor)}</b></span>
        <span className="mv-row-sub small muted"><span>{k.note}</span><span className="num">{Math.round(k.share * 100)}%</span></span>
        <span className="mv-share" aria-hidden="true"><i style={{ width: `${k.share * 100}%` }} /></span>
      </button>
      {open === k.key && <ul className="mv-lines" data-testid="mv-lines">
        {k.lines.map((l) => <li key={l.id}><span>{l.text}{l.storeRun ? " 🛒" : ""}<small className="muted"> · {l.where}{v.span !== "day" ? ` · ${short(l.date)}` : lineTime(l.at) ? ` · ${lineTime(l.at)}` : ""}</small></span><b className="num">{v.span === "day" ? usd(l.amountMinor) : usd0(l.amountMinor)}</b></li>)}
      </ul>}
    </div>))}
  </div>);
}

function Coming({ v }: { v: MV }) {
  const title = v.span === "day" ? "Coming up, next 7 days" : v.span === "month" ? `Still due in ${monthLong(v.from)}` : "Big costs ahead: trips and events";
  return (<div className="mv-block" data-testid="mv-coming">
    <h3>{title}</h3>
    {v.coming.length === 0 ? <p className="small muted">Nothing due.</p> : <>
      <ul className="mv-lines">{v.coming.slice(0, 8).map((c, i) => <li key={`${c.name}${c.date}${i}`}><span>{c.name}<small className="muted"> · {short(c.date)}</small></span><b className="num">{usd0(c.amountMinor)}</b></li>)}</ul>
      {v.coming.length > 8 && <p className="small muted">and {v.coming.length - 8} more</p>}
      <p className="small"><span className="muted">Total</span> <b className="num" data-testid="mv-coming-total">{usd0(v.comingMinor)}</b></p>
    </>}
  </div>);
}

function YouHave({ story, calm, v, ws, today }: { story: { checking: number; cash: number; debt: number }; calm: ReturnType<typeof moneyCalm>; v: MV; ws: Workspace; today: string }) {
  const cash = story.checking + story.cash;
  // Slice 145: each balance says how old it is (the date of its latest record), or that it isn't in NORTH yet.
  const asOf = useMemo(() => balanceAsOf(ws.accounts, ws.transactions, today), [ws.accounts, ws.transactions, today]);
  const dated = ws.accounts.filter((a) => a.currency === ws.currency && (asOf[a.id] || a.kind === "checking" || a.kind === "card"));
  const free = calm.safe.state === "ok" ? calm.safe.cashMinor - calm.safe.billsMinor : null;
  return (<div className="mv-block" data-testid="mv-have">
    <h3>You have</h3>
    <div className="mv-tiles">
      <div><span className="small muted">Checking and cash</span><b className="num" data-testid="mv-cash">{usd0(cash)}</b></div>
      <div><span className="small muted">Cards owed</span><b className="num" data-testid="mv-owed">{usd0(story.debt)}</b></div>
      {v.span === "year"
        ? <div><span className="small muted">By Dec 31</span><b className="num" data-testid="mv-free">{usd0(cash - story.debt + (v.restOfYearMinor ?? 0))}</b></div>
        : <div><span className="small muted">{calm.safe.state === "ok" && calm.safe.payday ? "Free to payday" : "Free to month end"}</span><b className="num" data-testid="mv-free">{free === null ? "—" : usd0(free)}</b></div>}
    </div>
    <p className="small muted" data-testid="mv-formula">{v.span === "year"
      ? "By Dec 31 = checking and cash − cards owed + what still comes in − what is still expected this year."
      : calm.safe.state === "ok" ? `Free = checking and cash ${usd0(calm.safe.cashMinor)} − bills and card payments due by ${short(calm.safe.until)} ${usd0(calm.safe.billsMinor)}.` : "Add a checking account to see what is free."}</p>
    {dated.length > 0 && <p className="small muted" data-testid="mv-asof">Balances as of: {dated.map((a) => `${a.name} ${asOf[a.id] ? short(asOf[a.id]!) : "not entered yet"}`).join(" · ")}</p>}
  </div>);
}
