/** Model output is rendered as plain text only: no HTML, no markdown links, no remote images. */
export function AiAnswer({ text, source, status }: { text: string; source: "model" | "deterministic"; status?: string }) {
  return (
    <div className="ai-answer" role="status">
      <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{text}</p>
      <p className="small muted" style={{ marginTop: 6 }}>{source === "model" ? "Local AI · review before acting" : "Computed by NORTH from your data — no AI model used"}{status ? ` · ${status}` : ""}</p>
    </div>
  );
}
