/**
 * Slice 133 (PBI 8, deck slide 16, dashboard A "Calm: one answer first"; owner-approved 2026-12-28 "Approve my picks":
 * A as the landing, Month first, a monthly bill on the day it's paid): one number you act on, three lines under it.
 * Each line opens its detail. Everything below it in Money stays as it was.
 */
import { useMemo, useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import { addDays, moneyCalm, type CalmCheck } from "@north/domain";
import { moneyInput } from "../derive.ts";
import { usd, usd0 } from "../fmt.ts";
import { prettyDate } from "../time.ts";
import { openMoney } from "../moneyNav.ts";

const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** "Fri 26", as the deck writes a day this month. */
export const dayShort = (iso: string) => `${WD[new Date(`${iso}T12:00:00`).getDay()]} ${Number(iso.slice(8))}`;
const checkText = (c: CalmCheck) => (c.kind === "stale" ? `${c.name} balance is ${c.ageDays} days old` : `${c.name} due ${prettyDate(c.due)}, nothing planned`);
const scrollTo = (testId: string) => document.querySelector(`[data-testid="${testId}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" });

export function MoneyCalm({ ws, today, children }: { ws: Workspace; today: string; children?: React.ReactNode }) {
  const c = useMemo(() => moneyCalm({ input: moneyInput(ws, today), accounts: ws.accounts, payments: ws.cardPayments ?? [], limit: ws.dayBudget }), [ws, today]);
  const [checksOpen, setChecksOpen] = useState(false);
  const safe = c.safe;
  const n = c.checks.length;
  return (
    <section className="card calm" data-testid="money-calm" aria-labelledby="calm-h">
      <header className="calm-head"><h2 id="calm-h">Money</h2><span className="calm-period" data-testid="calm-period">{MONTH[Number(c.month.slice(5, 7)) - 1]}</span></header>
      <div className="calm-safe" data-testid="calm-safe">
        <span className="calm-label">Safe to spend today</span>
        {safe.state === "unknown"
          ? <><b className="calm-big">Unknown</b><span className="small muted">Add a checking account to see it.</span></>
          : <><b className="calm-big num">{usd0(Math.max(0, safe.perDayMinor))}</b>
            <span className="small muted" data-testid="calm-safe-why">{safe.perDayMinor < 0
              ? `the bills due ${safe.payday ? "before payday" : "by the end of the month"} (${dayShort(safe.until)}) are ${usd0(safe.billsMinor - safe.cashMinor)} more than cash`
              : `after the bills due ${safe.payday ? `before payday (${dayShort(addDays(safe.until, 1))})` : `by the end of the month (${dayShort(safe.until)})`}`}</span></>}
      </div>
      <ul className="calm-lines">
        <li>{c.pace
          ? <button type="button" className="calm-line" data-testid="calm-month" onClick={() => scrollTo("your-year")}>
              <span className="calm-k">This month</span>
              <span className="calm-v"><b className="num">{usd0(Math.abs(c.pace.aheadMinor))}</b> {c.pace.aheadMinor >= 0 ? "ahead of" : "over"} what you planned to spend</span>
              <span className="calm-go" aria-hidden="true">›</span></button>
          : <div className="calm-line" data-testid="calm-month"><span className="calm-k">This month</span><span className="calm-v muted">No spending plan yet: set a daily limit on Today.</span></div>}</li>
        <li>{c.next
          ? <button type="button" className="calm-line" data-testid="calm-next" onClick={() => openMoney("commitments", "com-h")}>
              <span className="calm-k">Next bill</span>
              <span className="calm-v"><b>{c.next.name}</b> <b className="num">{usd(c.next.amountMinor).replace(/\.00$/, "")}</b> {dayShort(c.next.date)}{c.next.from ? ` · from ${c.next.from}` : ""}</span>
              <span className="calm-go" aria-hidden="true">›</span></button>
          : <div className="calm-line" data-testid="calm-next"><span className="calm-k">Next bill</span><span className="calm-v muted">None in the next two months.</span></div>}</li>
        <li>{n
          ? <button type="button" className="calm-line" data-testid="calm-check" aria-expanded={checksOpen} onClick={() => setChecksOpen(!checksOpen)}>
              <span className="calm-k">Check {n} thing{n === 1 ? "" : "s"}</span>
              {!checksOpen && <span className="calm-v">{checkText(c.checks[0]!)}{n > 1 ? ` · and ${n - 1} more` : ""}</span>}
              <span className="calm-go" aria-hidden="true">{checksOpen ? "⌃" : "›"}</span></button>
          : <div className="calm-line" data-testid="calm-check"><span className="calm-k">Check</span><span className="calm-v muted">Nothing needs a look.</span></div>}
          {checksOpen && n > 0 && <ul className="calm-checks" data-testid="calm-checks">{c.checks.map((x) => (
            <li key={x.id}><span>{checkText(x)}</span>
              {x.kind === "stale"
                ? <button type="button" className="btn small" onClick={() => openMoney("accounts", "acct-h")}>Update balance</button>
                : <button type="button" className="btn small" onClick={() => scrollTo("money-cards")}>Open cards</button>}</li>))}</ul>}
        </li>
      </ul>
      {children}
    </section>
  );
}
