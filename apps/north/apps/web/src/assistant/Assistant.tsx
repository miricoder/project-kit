import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ASSISTANT_MODEL, IDLE_MINUTES, type ChatMessage } from "@north/ai";
import { Modal } from "../components/ui.tsx";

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
  const value = useMemo<Ctx>(() => ({ status, progress, note, supported: deviceCanRun(), askWhen, setAskWhen, ensure, run, turnOn, turnOff }),
    [status, progress, note, askWhen, setAskWhen, ensure, run, turnOn, turnOff]);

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
    <section className="card" aria-labelledby="pa-h" data-testid="assistant-card"><h2 id="pa-h">📱 On-phone assistant</h2>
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
    </section>
  );
}

/** Status strip chip. */
export function AssistantChip() {
  const a = useAssistant();
  return <span className={`chip ${a.status === "on" ? "ok" : a.status === "loading" ? "warn" : "off"}`} data-testid="assistant-chip"><span className="dot" />{a.status === "on" ? "📱 AI assistant on" : a.status === "loading" ? `📱 AI assistant ${Math.round(a.progress * 100)}%` : "📱 AI assistant off"}</span>;
}
