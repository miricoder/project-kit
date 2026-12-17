import { Tip } from "../components/Tip.tsx";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ASSISTANT_MODEL, IDLE_MINUTES, type ChatMessage } from "@north/ai";
import { Modal } from "../components/ui.tsx";
import { useStore } from "../store.tsx";
import { logEntry, logMarkdown, readLogMarkdown, type AssistantEntry } from "@north/domain";

/**
 * Slice 75: the on-phone assistant. Off by default; NORTH asks before turning it on, downloads the model once
 * (kept in the browser's cache on this phone) and runs it on the phone's GPU with no network use. It turns itself
 * off after 10 idle minutes. It only suggests; every answer is checked and confirmed by the owner.
 */
export interface Engine { generate(messages: ChatMessage[]): Promise<string>; unload(): Promise<void> }
type Status = "off" | "loading" | "on" | "error";
export interface AskWhen { upload: boolean; reply: boolean }
interface Ctx {
  status: Status; progress: number; note: string; supported: boolean; askWhen: AskWhen;
  setAskWhen: (a: AskWhen) => void;
  /** Ask the owner (once) to turn it on for `reason`; resolves true when it is on. */
  ensure: (reason: string) => Promise<boolean>;
  run: (messages: ChatMessage[]) => Promise<string>;
  turnOn: () => Promise<boolean>; turnOff: () => void;
  /** Slice 76: note what a job did (counts and place only, never the rows or text). */
  record: (job: AssistantEntry["job"], asked: number, suggested: number, where: string) => void;
}
const AssistantCtx = createContext<Ctx | null>(null);
export const useAssistant = () => useContext(AssistantCtx)!;

const KEY = "north.assistant.askWhen";
const testEngine = () => (globalThis as unknown as { __northTestEngine?: Engine }).__northTestEngine;
export const deviceCanRun = () => !!testEngine() || (typeof navigator !== "undefined" && "gpu" in navigator);

async function loadEngine(onProgress: (p: number, text: string) => void): Promise<Engine> {
  const t = testEngine();
  if (t) { onProgress(1, "Ready"); return t; }
  if (!("gpu" in navigator)) throw new Error("This browser has no WebGPU, which the assistant needs. Update iOS or use a newer browser.");
  const webllm = await import("@mlc-ai/web-llm");
  const engine = await webllm.CreateMLCEngine(ASSISTANT_MODEL.id, { initProgressCallback: (r) => onProgress(r.progress, r.text) });
  return {
    generate: async (messages) => {
      const r = await engine.chat.completions.create({ messages, temperature: 0, max_tokens: 900 });
      return r.choices[0]?.message.content ?? "";
    },
    unload: () => engine.unload(),
  };
}

export function AssistantProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("off");
  const [progress, setProgress] = useState(0);
  const [note, setNote] = useState("");
  const [askWhen, setAsk] = useState<AskWhen>(() => { try { return { upload: true, reply: true, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return { upload: true, reply: true }; } });
  const { ws, dispatch } = useStore();
  const wsRef = useRef(ws); wsRef.current = ws;
  const noteJob = useCallback((job: AssistantEntry["job"], asked: number, suggested: number, where: string) => {
    const a = wsRef.current?.assistant ?? { keep: "phone" as const, log: [] };
    dispatch({ type: "patch", patch: { assistant: { ...a, log: logEntry(a.log, { id: crypto.randomUUID(), at: new Date().toISOString(), job, asked, suggested, where, model: ASSISTANT_MODEL.name }) } } });
  }, [dispatch]);
  const [asking, setAsking] = useState<{ reason: string; done: (ok: boolean) => void } | null>(null);
  const engine = useRef<Engine | null>(null), loading = useRef<Promise<boolean> | null>(null), idle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const turnOff = useCallback(() => {
    clearTimeout(idle.current);
    const e = engine.current; engine.current = null;
    void e?.unload().catch(() => {});
    setStatus("off"); setProgress(0); setNote("");
  }, []);
  const touch = useCallback(() => { clearTimeout(idle.current); idle.current = setTimeout(() => { turnOff(); setNote(`Turned off after ${IDLE_MINUTES} idle minutes.`); }, IDLE_MINUTES * 60_000); }, [turnOff]);
  const turnOn = useCallback(async () => {
    if (engine.current) { touch(); return true; }
    if (loading.current) return loading.current;
    setStatus("loading"); setNote("Getting the model ready on this phone…"); setProgress(0);
    loading.current = loadEngine((p, text) => { setProgress(p); setNote(text.slice(0, 160)); })
      .then((e) => { engine.current = e; setStatus("on"); setNote("offline on this phone"); touch(); return true; })
      .catch((err: unknown) => { setStatus("error"); setNote(err instanceof Error ? err.message : "The assistant could not start."); return false; })
      .finally(() => { loading.current = null; });
    return loading.current;
  }, [touch]);
  const ensure = useCallback((reason: string) => (engine.current ? Promise.resolve(true) : new Promise<boolean>((done) => setAsking({ reason, done }))), []);
  const run = useCallback(async (messages: ChatMessage[]) => {
    if (!engine.current && !(await turnOn())) throw new Error("The assistant is off.");
    touch();
    const out = await engine.current!.generate(messages);
    touch();
    return out;
  }, [turnOn, touch]);
  const setAskWhen = useCallback((a: AskWhen) => { setAsk(a); try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* private mode */ } }, []);
  useEffect(() => () => clearTimeout(idle.current), []);
  const value = useMemo<Ctx>(() => ({ status, progress, note, supported: deviceCanRun(), askWhen, setAskWhen, ensure, run, turnOn, turnOff, record: noteJob }),
    [status, progress, note, askWhen, setAskWhen, ensure, run, turnOn, turnOff, noteJob]);

  return (
    <AssistantCtx.Provider value={value}>
      {children}
      {asking && <Modal open onClose={() => { asking.done(false); setAsking(null); }} title="Turn on the on-phone assistant?">
        <div className="grid" style={{ gap: 10 }} data-testid="assistant-ask">
          <p style={{ margin: 0 }}>{asking.reason}</p>
          <p className="small muted" style={{ margin: 0 }}>It runs on this phone with no internet use. The first time, NORTH downloads the open-source model ({ASSISTANT_MODEL.name}, about {Math.round(ASSISTANT_MODEL.sizeMB / 100) / 10} GB) and keeps it on the phone. It only suggests; you confirm. It turns off after {IDLE_MINUTES} idle minutes.</p>
          {status === "loading" && <p className="small" role="status" data-testid="assistant-progress">{Math.round(progress * 100)}% · {note}</p>}
          {status === "error" && <p className="small warn-text" role="alert">{note}</p>}
          <div className="controls">
            <button type="button" className="btn primary" data-testid="assistant-yes" disabled={status === "loading"}
              onClick={async () => { const ok = await turnOn(); if (ok) { asking.done(true); setAsking(null); } }}>{status === "loading" ? "Starting…" : "Turn on"}</button>
            <button type="button" className="btn ghost" data-testid="assistant-no" onClick={() => { asking.done(false); setAsking(null); }}>Not now</button>
          </div>
        </div>
      </Modal>}
    </AssistantCtx.Provider>
  );
}

/** Workspace card: turn the on-phone assistant on or off and choose when NORTH offers it. */
export function AssistantCard() {
  const a = useAssistant();
  const set = (k: keyof AskWhen) => (e: { target: { checked: boolean } }) => a.setAskWhen({ ...a.askWhen, [k]: e.target.checked });
  return (
    <section className="card" aria-labelledby="pa-h" data-testid="assistant-card"><h2><span id="pa-h">📱 On-phone assistant</span> <Tip id="ai-sees">It only sees what you upload or paste in a window's <b>Budget</b> (Upload costs, Ask Claude). It does not read Compass, your plans or costs you already saved. Tap <b>📱 AI assistant</b> in the status bar to turn it on or off.</Tip></h2>
      <p className="muted small">An open-source model ({ASSISTANT_MODEL.name}, {ASSISTANT_MODEL.license}, about {Math.round(ASSISTANT_MODEL.sizeMB / 100) / 10} GB once) that runs on this phone with no internet use. It sorts uploaded costs and reads price replies; you confirm every suggestion. Off until you turn it on; off again after {IDLE_MINUTES} idle minutes.</p>
      {!a.supported && <p className="small warn-text" data-testid="assistant-unsupported">This browser has no WebGPU, so the assistant can't run here. NORTH still works without it.</p>}
      <p className="small" role="status" data-testid="assistant-state">{a.status === "on" ? "On" : a.status === "loading" ? `Starting · ${Math.round(a.progress * 100)}%` : a.status === "error" ? "Could not start" : "Off"}{a.note ? ` · ${a.note}` : ""}</p>
      <div className="controls">
        {a.status === "on" || a.status === "loading"
          ? <button type="button" className="btn" data-testid="assistant-off" onClick={a.turnOff}>Turn off</button>
          : <button type="button" className="btn primary" data-testid="assistant-on" disabled={!a.supported} onClick={() => void a.turnOn()}>Turn on</button>}
      </div>
      <fieldset className="grid small" style={{ gap: 0, border: 0, padding: 0, marginTop: 8 }}><legend className="muted">Offer it when</legend>
        <label className="check"><input type="checkbox" checked={a.askWhen.upload} onChange={set("upload")} data-testid="ask-upload" /> uploaded costs need a window or kind</label>
        <label className="check"><input type="checkbox" checked={a.askWhen.reply} onChange={set("reply")} data-testid="ask-reply" /> a price reply has no COST lines</label>
      </fieldset>
      <AssistantData />
    </section>
  );
}

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * Slice 76: the assistant's notes — where they are kept, review, a .md copy (share sheet: Drive, Files, Notes),
 * wipe with a receipt, and bring back from a .md copy.
 */
function AssistantData() {
  const { ws, dispatch, server } = useStore();
  const a = ws?.assistant ?? { keep: "phone" as const, log: [] };
  const linked = !!server.link?.linked;
  const [review, setReview] = useState(false);
  const [wiping, setWiping] = useState(false);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState("");
  const [receipt, setReceipt] = useState("");
  const save = (next: typeof a) => dispatch({ type: "patch", patch: { assistant: next } });
  const copy = async () => {
    const now = new Date().toISOString(), name = `north-assistant-log-${now.slice(0, 10)}.md`;
    const file = new File([logMarkdown(a.log, now)], name, { type: "text/markdown" });
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: "NORTH assistant log" }); setCopied(true); setMsg("Copy shared. Pick Drive, Files or Notes in the share sheet."); return; }
    } catch (e) { if (e instanceof DOMException && e.name === "AbortError") { setMsg("Copy not saved."); return; } }
    const url = URL.createObjectURL(file), link = document.createElement("a");
    link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    setCopied(true); setMsg(`Saved ${name}.`);
  };
  const wipe = () => {
    const n = a.log.length, where = a.keep === "server" ? "this phone and your server" : "this phone";
    save({ ...a, log: [] });
    setReceipt(`Wiped ${n} note${n === 1 ? "" : "s"} from ${where} on ${when(new Date().toISOString())}. .md copy saved first: ${copied ? "yes" : "no"}.`);
    setWiping(false); setMsg(""); setCopied(false);
  };
  const restore = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 512_000) { setMsg("That file is too big to be a NORTH assistant log."); return; }
    const r = readLogMarkdown(await f.text(), a.log);
    if (r.error) { setMsg(r.error); return; }
    save({ ...a, log: r.entries }); setReceipt("");
    setMsg(r.added ? `Brought back ${r.added} note${r.added === 1 ? "" : "s"}.` : "Those notes are already here.");
  };
  return (
    <div className="assistant-data" data-testid="assistant-data">
      <h3>What it kept</h3>
      <p className="small muted" style={{ margin: 0 }}>A note of each job: when, what, where and how many suggestions. Never your bank rows or the reply text.</p>
      <fieldset className="grid small" style={{ gap: 0, border: 0, padding: 0 }}><legend className="muted">Keep notes on</legend>
        <label className="check"><input type="radio" name="assistant-keep" checked={a.keep === "phone"} onChange={() => save({ ...a, keep: "phone" })} data-testid="keep-phone" /> This phone only</label>
        <label className="check"><input type="radio" name="assistant-keep" checked={a.keep === "server"} disabled={!linked && a.keep !== "server"} onChange={() => save({ ...a, keep: "server" })} data-testid="keep-server" /> This phone and my server (MongoDB){linked ? "" : " · link your server first"}</label>
      </fieldset>
      <p className="small" data-testid="assistant-count"><b>{a.log.length} note{a.log.length === 1 ? "" : "s"}</b> on {a.keep === "server" ? "this phone and your server" : "this phone"}</p>
      {review && <ul className="assistant-log small" data-testid="assistant-log">{[...a.log].reverse().map((e) => (
        <li key={e.id}>{when(e.at)} · {e.job === "sort" ? `Sorted ${e.asked} cost${e.asked === 1 ? "" : "s"}` : "Read a reply"} · {e.suggested} suggestion{e.suggested === 1 ? "" : "s"} · {e.where}</li>))}</ul>}
      <div className="controls">
        <button type="button" className="btn" data-testid="assistant-review" disabled={!a.log.length} onClick={() => setReview(!review)}>{review ? "Hide" : "Review"}</button>
        <button type="button" className="btn" data-testid="assistant-copy" disabled={!a.log.length} onClick={() => void copy()}>Save .md copy</button>
        <button type="button" className="btn danger" data-testid="assistant-wipe" disabled={!a.log.length} onClick={() => setWiping(true)}>Wipe</button>
        <label className="btn">Bring back from .md<input type="file" accept=".md,text/markdown,text/plain" hidden data-testid="assistant-restore" onChange={(e) => { void restore(e.target.files?.[0]); e.target.value = ""; }} /></label>
      </div>
      {msg && <p className="small" role="status" data-testid="assistant-data-msg">{msg}</p>}
      {receipt && <p className="small callout ok" role="status" data-testid="assistant-receipt">{receipt}</p>}
      {wiping && <Modal open onClose={() => setWiping(false)} title="Wipe the assistant's notes?">
        <div className="grid" style={{ gap: 10 }} data-testid="assistant-wipe-ask">
          <p style={{ margin: 0 }}>{a.log.length} note{a.log.length === 1 ? "" : "s"} will be removed from {a.keep === "server" ? "this phone and your server" : "this phone"}. {copied ? "Your .md copy is saved." : "Save a .md copy first to keep them."}</p>
          <div className="controls">
            {!copied && <button type="button" className="btn" data-testid="assistant-wipe-copy" onClick={() => void copy()}>Save .md copy</button>}
            <button type="button" className="btn danger" data-testid="assistant-wipe-yes" onClick={wipe}>Wipe</button>
            <button type="button" className="btn ghost" onClick={() => setWiping(false)}>Keep</button>
          </div>
        </div>
      </Modal>}
    </div>
  );
}

/** Status strip chip: tap to turn the assistant on (asks first) or off. */
export function AssistantChip() {
  const a = useAssistant();
  const on = a.status === "on", busy = a.status === "loading";
  const label = on ? "📱 AI assistant on" : busy ? `📱 AI assistant ${Math.round(a.progress * 100)}%` : "📱 AI assistant off";
  return (
    <button type="button" className={`chip chip-btn ${on ? "ok" : busy ? "warn" : "off"}`} data-testid="assistant-chip" aria-pressed={on}
      aria-label={on ? "AI assistant on. Tap to turn it off" : busy ? "AI assistant starting" : "AI assistant off. Tap to turn it on"}
      onClick={() => { if (on || busy) a.turnOff(); else void a.ensure("Turn on the on-phone assistant now? It sorts uploaded costs and reads price replies for you to confirm."); }}>
      <span className="dot" />{label}</button>
  );
}
