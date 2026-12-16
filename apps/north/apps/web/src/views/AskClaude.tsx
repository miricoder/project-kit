import { useMemo, useState } from "react";
import { addCost, claudeBrief, COST_KINDS, estimateLines, missingKinds, readClaudeReply, usd, type ClaudeLine, type CostKind, type TimeWindow } from "@north/domain";
import { Modal } from "../components/ui.tsx";

/**
 * Slice 72: ask Claude for prices. You see exactly what is shared, copy it into Claude (which looks prices up
 * on the web), then paste the reply back. Prices land as yellow estimates until you approve the budget.
 */
export function AskClaude({ w, onSave, onClose }: { w: TimeWindow; onSave: (w: TimeWindow, n: number) => void; onClose: () => void }) {
  const [from, setFrom] = useState("");
  const [party, setParty] = useState(1);
  const [kinds, setKinds] = useState<CostKind[]>(() => missingKinds(w));
  const [copied, setCopied] = useState("");
  const [reply, setReply] = useState("");
  const [found, setFound] = useState<{ lines: ClaudeLine[]; problems: string[] } | null>(null);
  const brief = useMemo(() => claudeBrief(w, { from, kinds, party }), [w, from, kinds, party]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(brief); setCopied("Copied. Paste it into Claude, then paste Claude's reply below."); }
    catch { setCopied("Copy did not work here: select the text above and copy it."); }
    window.open(`https://claude.ai/new?q=${encodeURIComponent(brief)}`, "_blank", "noopener");
  };
  const total = (found?.lines ?? []).reduce((s, l) => s + l.amount, 0);
  return (
    <Modal open onClose={onClose} title="Ask Claude for prices" className="ask-claude-dialog">
      <div className="ask-claude" data-testid="ask-claude">
        <div className="claude-who">
          <label className="field">Travelling from<input value={from} maxLength={80} onChange={(e) => setFrom(e.target.value)} placeholder="Optional, e.g. Berlin" data-testid="claude-from" /></label>
          <label className="field">People<input type="number" min={1} max={20} value={party} onChange={(e) => setParty(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} data-testid="claude-party" /></label>
        </div>
        <div className="claude-kinds" role="group" aria-label="Prices for">
          {COST_KINDS.map((k) => <label key={k.id} className="check small"><input type="checkbox" checked={kinds.includes(k.id)} onChange={(e) => setKinds((x) => (e.target.checked ? [...x, k.id] : x.filter((y) => y !== k.id)))} /> {k.label}</label>)}
        </div>
        <h3 className="small muted" style={{ margin: 0 }}>What will be shared</h3>
        <pre className="claude-brief" data-testid="claude-brief">{brief}</pre>
        <p className="small muted" style={{ margin: 0 }}>Not shared: balances, accounts, other windows. NORTH sends nothing itself; you paste it.</p>
        <button type="button" className="btn primary" data-testid="claude-copy" onClick={() => void copy()}>Copy and open Claude</button>
        {copied && <p className="small" role="status" data-testid="claude-copied">{copied}</p>}
        <label className="field">Then paste Claude's reply
          <textarea rows={5} value={reply} maxLength={50_000} onChange={(e) => { setReply(e.target.value); setFound(null); }} placeholder="Paste here…" data-testid="claude-reply" /></label>
        <button type="button" className="btn" data-testid="claude-read" disabled={!reply.trim()} onClick={() => setFound(readClaudeReply(reply, w))}>Read the reply</button>
        {found && <section className="claude-found" data-testid="claude-found">
          {found.lines.length > 0 && <>
            <h3 style={{ margin: 0 }}>Prices from Claude · {usd(total)}</h3>
            <ul className="day-costs">{found.lines.map((l, i) => (
              <li key={i} data-testid="claude-line"><span className="grow">{l.text} <span className="small muted">· {COST_KINDS.find((k) => k.id === l.kind)!.label}{l.day ? ` · ${new Date(`${l.day}T12:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : " · whole window"}{l.source ? ` · ${l.source}` : ""}</span></span>
                <b className="est">{usd(l.amount)}</b></li>))}</ul></>}
          {found.problems.map((p, i) => <p key={i} className="small warn-text" role="alert">{p}</p>)}
          {found.lines.length > 0 && <button type="button" className="btn primary" data-testid="claude-use"
            onClick={() => { let next = w; for (const l of estimateLines(found.lines, new Date().toISOString(), () => crypto.randomUUID())) next = addCost(next, l); onSave(next, found.lines.length); }}>
            Use these {found.lines.length} as estimates</button>}
        </section>}
      </div>
    </Modal>
  );
}
