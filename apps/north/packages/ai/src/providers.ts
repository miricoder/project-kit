/** Provider-independent model access (ADR-0010). Models are untrusted components. */
export interface ChatMessage { role: "system" | "user"; content: string }
export interface ModelProvider {
  readonly id: string; readonly digest: string;
  generate(req: { messages: ChatMessage[]; signal: AbortSignal; maxOutputTokens: number }): Promise<string>;
}

/** Deterministic scripted provider for tests and CI. Never calls the network. */
export class MockProvider implements ModelProvider {
  readonly id = "mock"; readonly digest = "mock";
  private fn: (messages: ChatMessage[], signal: AbortSignal) => string | Promise<string>;
  constructor(fn: (messages: ChatMessage[], signal: AbortSignal) => string | Promise<string>) { this.fn = fn; }
  async generate(req: { messages: ChatMessage[]; signal: AbortSignal }): Promise<string> { return this.fn(req.messages, req.signal); }
}

/** Always unavailable: used where no local model is configured (e.g. the browser). */
export class UnavailableProvider implements ModelProvider {
  readonly id = "none"; readonly digest = "none";
  async generate(): Promise<string> { throw Object.assign(new Error("no local model configured"), { code: "MODEL_UNAVAILABLE" }); }
}

/** Loopback, the compose service name, or the Docker Desktop host alias (Ollama running natively on the same Mac). */
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1", "ollama", "host.docker.internal"]);

/** Local Ollama (Qwen3 4B/8B by default). Refuses any non-local base URL: no silent remote inference. */
export class OllamaProvider implements ModelProvider {
  readonly id: string; readonly digest: string;
  private base: string; private fetchImpl: typeof fetch;
  constructor(o: { baseUrl: string; model: string; digest: string; fetchImpl?: (url: string, init: RequestInit) => Promise<Response> }) {
    const u = new URL(o.baseUrl);
    if (!LOCAL_HOSTS.has(u.hostname) || !/^https?:$/.test(u.protocol)) throw new Error(`Ollama must be local (loopback or the private compose network), not ${u.hostname}`);
    this.base = u.toString().replace(/\/$/, ""); this.id = o.model; this.digest = o.digest;
    this.fetchImpl = (o.fetchImpl ?? fetch) as typeof fetch;
  }
  async generate(req: { messages: ChatMessage[]; signal: AbortSignal; maxOutputTokens: number }): Promise<string> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.base}/api/chat`, {
        method: "POST", signal: req.signal, headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: this.id, messages: req.messages, stream: false, format: "json", options: { temperature: 0.1, num_predict: req.maxOutputTokens } }),
      });
    } catch (e) { throw Object.assign(new Error(`local model unreachable: ${(e as Error).message}`), { code: "MODEL_UNAVAILABLE" }); }
    if (!res.ok) throw Object.assign(new Error(`local model error ${res.status}`), { code: "MODEL_UNAVAILABLE" });
    const body = await res.json() as { message?: { content?: unknown } };
    if (typeof body.message?.content !== "string") throw Object.assign(new Error("malformed model response"), { code: "MODEL_UNAVAILABLE" });
    return body.message.content;
  }
}
