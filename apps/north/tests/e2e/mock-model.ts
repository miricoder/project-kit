import { MockProvider } from "../../packages/ai/src/index.ts";

/** Scripted stand-in for Ollama in e2e: proposes lowering the first commitment by 100 USD when asked to save. */
export const mockModel = new MockProvider((messages) => {
  const user = messages.find((m) => m.role === "user")?.content ?? "";
  const ctx = JSON.parse(user.slice(user.indexOf("CONTEXT:\n") + 9).split("\n")[0]!) as { rules: Array<{ id: string; amountMinor: number }> };
  const rule = ctx.rules[0];
  if (/sav/i.test(user) && rule) return JSON.stringify({ kind: "proposal", intent: "lower a commitment", explanation: "Lowering this commitment by $100 frees cash every month.",
    changes: [{ ruleId: rule.id, field: "amountMinor", from: rule.amountMinor, to: rule.amountMinor - 10_000 }], citations: [rule.id] });
  return JSON.stringify({ kind: "explanation", text: "Your forecast is driven mostly by your recurring commitments.", citations: [] });
});
