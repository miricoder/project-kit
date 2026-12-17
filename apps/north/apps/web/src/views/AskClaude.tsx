import { Tip } from "../components/Tip.tsx";
import { useMemo, useState } from "react";
import { addCost, claudeBrief, COST_KINDS, estimateLines, missingKinds, readClaudeReply, usd, type ClaudeLine, type CostKind, type TimeWindow } from "@north/domain";
import { Modal } from "../components/ui.tsx";
import { readReplyMessages, replyAsCostLines } from "@north/ai";
import { useAssistant } from "../assistant/Assistant.tsx";
import { windowDays } from "@north/domain";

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
  const ai = useAssistant();
  const [aiMsg, setAiMsg] = useState("");
  /** Slice 75: a reply without COST lines is read by the on-phone assistant, then checked like any other reply. */
  const readWithAssistant = async () => {
    if (!(await ai.ensure("Read this reply on the phone and pull out the prices? You check every line before using it."))) return;
    setAiMsg("Reading on this phone…");
    try {
      const d = windowDays(w);
      const lines = replyAsCostLines(await ai.run(readReplyMessages(reply, { from: d[0]!, to: d.at(-1)! })));
      const r = lines ? readClaudeReply(lines, w) : { lines: [], problems: [] };
      setFound({ lines: r.lines, problems: r.problems });
      ai.record("reply", 1, r.lines.length, w.title);
      setAiMsg(r.lines.length ? `Read by the on-phone assistant: ${r.lines.length} price${r.lines.length === 1 ? "" : "s"}. Check them before using.` : "The assistant found no prices it could check. Ask Claude again for COST lines.");
    } catch (e) { setAiMsg(e instanceof Error ? e.message : "The assistant could not read this."); }
  };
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
        <p className="qh-row"><Tip id="ai-claude" label="Claude or the on-phone assistant?"><b>Claude finds the prices.</b> Copy the question to the Claude app, then paste its reply here. If NORTH can't read the reply, the <b>📱 on-phone assistant</b> can turn it into cost lines for you to confirm.</Tip></p>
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
          <textarea rows={5} value={reply} maxLength={50_000} onChange={(e) => { setReply(e.target.value); setFound(null); setAiMsg(""); }} placeholder="Paste here…" data-testid="claude-reply" /></label>
        <button type="button" className="btn" data-testid="claude-read" disabled={!reply.trim()} onClick={() => { setFound(readClaudeReply(reply, w)); setAiMsg(""); }}>Read the reply</button>
        {found && !found.lines.length && reply.trim() && ai.askWhen.reply && <button type="button" className="btn" data-testid="claude-assistant" onClick={() => void readWithAssistant()}>📱 Read it with the on-phone assistant</button>}
        {aiMsg && <p className="small" role="status" data-testid="claude-assistant-msg">{aiMsg}</p>}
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
