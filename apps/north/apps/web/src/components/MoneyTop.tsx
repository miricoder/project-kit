/**
 * Slice 145 (asks review step 2, owner 2026-12-31 "Add 3 lines on top"): Money opens with three answers, above the
 * page approved in slice 140, which stays as it was. Left today, Until payday (tap for the sum) and Watch (tap for
 * each thing, with what to do). Each number says where it came from and how old it is. An unknown shows "—" and
 * says what to add, never $0. Nothing is stored by looking; the buttons do only what they say.
 */
import { useMemo, useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import { addDays, answerBill, billQuestions, billQuestionText, ordinal, type BillQuestion, type CalmCheck, type CardPayment, type MoneyCalm, type MoneyView as MV } from "@north/domain";
import { useStore } from "../store.tsx";
import { usd, usd0 } from "../fmt.ts";
import { prettyDate } from "../time.ts";
import { openMoney } from "../moneyNav.ts";

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** "Fri Jan 1". */
export const dayName = (iso: string) => `${WD[new Date(`${iso}T12:00:00`).getDay()]} ${prettyDate(iso)}`;
const checkText = (c: CalmCheck) => (c.kind === "stale"
  ? `${c.name} balance is ${c.ageDays} days old`
  : `${c.name} due ${dayName(c.due)}, nothing planned`);
const updateBalance = () => openMoney("accounts", "acct-h");

export function MoneyTop({ ws, today, day, calm, onLimit }: { ws: Workspace; today: string; day: MV; calm: MoneyCalm; onLimit: () => void }) {
  const { dispatch } = useStore();
  const [open, setOpen] = useState<"sum" | "watch" | null>(null);
  const [said, setSaid] = useState<{ text: string; undo?: Partial<Workspace> } | null>(null);
  const qs = useMemo(() => billQuestions({ transactions: ws.transactions, dayCosts: ws.dayCosts ?? [], rules: ws.rules, today }), [ws.transactions, ws.dayCosts, ws.rules, today]);
  const toggle = (k: "sum" | "watch") => setOpen((o) => (o === k ? null : k));

  // 1. Left today: the daily limit less what is spent today, and what it was spent on.
  const of = day.ofMinor, over = day.overMinor ?? 0;
  const spentLines = day.kinds.flatMap((k) => k.lines).sort((a, b) => b.amountMinor - a.amountMinor);
  const spentText = spentLines.length === 0 ? "nothing spent yet"
    : `${spentLines.slice(0, 3).map((l) => `${l.text} ${usd(l.amountMinor)}`).join(" + ")}${spentLines.length > 3 ? ` and ${spentLines.length - 3} more` : ""} so far`;

  // 2. Until payday: cash as of its date, less the bills due before payday.
  const safe = calm.safe;
  const known = safe.state === "ok" ? safe.cash.filter((c) => c.asOf !== null) : [];
  const oldest = known.reduce<string | null>((m, c) => (!m || c.asOf! < m ? c.asOf : m), null);
  const newest = known.reduce<string | null>((m, c) => (!m || c.asOf! > m ? c.asOf : m), null);
  const asOfText = oldest === newest ? `as of ${prettyDate(oldest ?? "")}` : `balances from ${prettyDate(oldest ?? "")} to ${prettyDate(newest ?? "")}`;
  const untilLabel = safe.state !== "ok" ? "Until payday"
    : safe.payday ? `Until payday, ${dayName(addDays(safe.until, 1))}` : `Until month end, ${dayName(safe.until)}`;

  // 3. Watch: old balances, cards due with nothing planned, and lines that look like a monthly bill.
  const n = calm.checks.length + qs.length;
  const first = calm.checks[0] ? checkText(calm.checks[0]) : qs[0] ? billQuestionText(qs[0]) : "";

  const answer = (q: BillQuestion, a: "bill" | "not") => {
    const r = answerBill(q, a, ws.accounts.find((x) => x.kind === "checking")?.id ?? "chk");
    setSaid({ text: a === "bill" ? `${q.name} is a monthly bill: ${usd0(q.amountMinor)} near the ${ordinal(q.day)}.` : `${q.name} stays a one-off. It won't be asked again.`, undo: { rules: ws.rules } });
    dispatch({ type: "patch", patch: { rules: [...ws.rules, r] } });
  };
  const planCard = (c: Extract<CalmCheck, { kind: "card" }>) => {
    const payments = ws.cardPayments ?? [];
    const fromId = ws.accounts.find((a) => a.kind === "checking")?.id ?? ws.accounts.find((a) => a.kind !== "card")?.id ?? "";
    const p: CardPayment = { id: crypto.randomUUID(), cardId: c.id.slice("card:".length), fromId, amountMinor: c.offer.amountMinor, date: c.offer.date, basis: c.offer.basis, status: "planned", createdAt: new Date().toISOString() };
    setSaid({ text: `Planned: ${usd(p.amountMinor)} to ${c.name} on ${dayName(p.date)}.`, undo: { cardPayments: payments } });
    dispatch({ type: "patch", patch: { cardPayments: [...payments, p] } });
  };

  return (
    <div className="mv-top" data-testid="mv-top">
      <div className="mv-q" data-testid="mv-q-today">
        <span className="mv-q-k">Left today</span>
        <b className={`mv-q-v num${over > 0 ? " warn-text" : ""}`} data-testid="mv-q-today-v">{of === null ? "—" : over > 0 ? `${usd(over)} over` : usd(-over)}</b>
        <span className="mv-q-src small muted" data-testid="mv-q-today-src">{of === null
          ? <>No daily limit set. <button type="button" className="btn ghost" onClick={onLimit}>Set a daily limit</button></>
          : `of ${usd0(of)} limit · ${spentText}`}</span>
      </div>

      {safe.state !== "ok" || known.length === 0
        ? <div className="mv-q" data-testid="mv-q-payday">
            <span className="mv-q-k">{untilLabel}</span>
            <b className="mv-q-v num" data-testid="mv-q-payday-v">—</b>
            <span className="mv-q-src small muted" data-testid="mv-q-payday-src">{safe.state !== "ok" ? "No checking account yet." : "Your checking balance isn't in NORTH yet."}{" "}
              <button type="button" className="btn ghost" onClick={updateBalance}>{safe.state !== "ok" ? "Add accounts" : "Add it"}</button></span>
          </div>
        : <>
          <button type="button" className="mv-q" data-testid="mv-q-payday" aria-expanded={open === "sum"} onClick={() => toggle("sum")}>
            <span className="mv-q-k">{untilLabel}</span>
            <b className={`mv-q-v num${safe.cashMinor - safe.billsMinor < 0 ? " warn-text" : ""}`} data-testid="mv-q-payday-v">{usd0(safe.cashMinor - safe.billsMinor)}</b>
            <span className="mv-q-src small muted" data-testid="mv-q-payday-src">checking and cash {asOfText}, minus {safe.bills.length === 0 ? "no bills" : `${safe.bills.length} bill${safe.bills.length === 1 ? "" : "s"}`} due · tap to {open === "sum" ? "close" : "see the sum"}</span>
          </button>
          {open === "sum" && <ul className="mv-sum" data-testid="mv-sum">
            {safe.cash.map((c) => <li key={c.id}><span>{c.name}{c.asOf ? <small className="muted">, as of {prettyDate(c.asOf)}</small> : <small className="muted">, no balance yet (not counted)</small>}</span><b className="num">{usd0(c.amountMinor)}</b></li>)}
            {safe.bills.map((b, i) => <li key={`${b.name}${b.date}${i}`}><span>{b.name}<small className="muted">, {dayName(b.date)}</small></span><b className="num">−{usd0(b.amountMinor)}</b></li>)}
            <li className="mv-sum-total"><span><b>Left</b></span><b className="num">{usd0(safe.cashMinor - safe.billsMinor)}</b></li>
            <li className="mv-sum-ask"><span className="small muted">Is {usd0(safe.cashMinor)} still right?</span><button type="button" className="btn small" onClick={updateBalance}>Update balance</button></li>
          </ul>}
        </>}

      {n === 0
        ? <div className="mv-q" data-testid="mv-q-watch"><span className="mv-q-k">Watch</span><b className="mv-q-v num" data-testid="mv-q-watch-v">0</b><span className="mv-q-src small muted">Nothing needs a look.</span></div>
        : <button type="button" className="mv-q" data-testid="mv-q-watch" aria-expanded={open === "watch"} onClick={() => toggle("watch")}>
            <span className="mv-q-k">Watch</span>
            <b className="mv-q-v num warn-text" data-testid="mv-q-watch-v">{n}</b>
            <span className="mv-q-src small muted" data-testid="mv-q-watch-src">{first}{n > 1 ? ` · and ${n - 1} more` : ""}</span>
          </button>}
      {open === "watch" && n > 0 && <ul className="calm-checks mv-watch" data-testid="mv-watch">
        {calm.checks.map((x) => <li key={x.id}><span>{checkText(x)}</span>
          {x.kind === "stale"
            ? <button type="button" className="btn small" onClick={updateBalance}>Update balance</button>
            : <button type="button" className="btn small" onClick={() => planCard(x)}>Plan {usd(x.offer.amountMinor)} on {dayName(x.offer.date)}?</button>}</li>)}
        {qs.map((q) => <li key={q.key} className="calm-ask"><span>{billQuestionText(q)}</span>
          <span className="calm-ask-acts"><button type="button" className="btn small primary" onClick={() => answer(q, "bill")}>Monthly bill</button>
            <button type="button" className="btn small" onClick={() => answer(q, "not")}>Not a bill</button></span></li>)}
      </ul>}
      {said && <p className="small" role="status" data-testid="mv-top-said">{said.text}{said.undo && <> <button type="button" className="btn ghost" onClick={() => {
        dispatch({ type: "patch", patch: said.undo! }); setSaid({ text: "Undone." }); }}>Undo</button></>}</p>}
    </div>
  );
}
