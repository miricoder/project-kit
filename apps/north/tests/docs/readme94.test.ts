import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Slice 94 (Task 3): the README explains NORTH end to end. Its topic table links to one section per topic,
// each with a flow diagram and a stored / read / used / remove table, and no link may point at a missing heading.
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const readme = readFileSync(resolve(root, "README.md"), "utf8");

/** GitHub's heading anchors: lower case, punctuation dropped, spaces to hyphens, repeats numbered. */
function anchors(md: string): Set<string> {
  const out = new Set<string>(); const seen = new Map<string, number>();
  let fence = false;
  for (const line of md.split("\n")) {
    if (/^```/.test(line)) { fence = !fence; continue; }
    const m = !fence && /^#{1,6}\s+(.*)$/.exec(line);
    if (!m) continue;
    const base = m[1]!.trim().replace(/`/g, "").toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");
    const n = seen.get(base) ?? 0; seen.set(base, n + 1);
    out.add(n ? `${base}-${n}` : base);
  }
  return out;
}
const links = (md: string) => [...md.replace(/```[\s\S]*?```/g, "").matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]!);
/** The README section that starts at a heading with this anchor, up to the next heading of the same or higher level. */
function section(md: string, anchor: string): string {
  const lines = md.split("\n"); let start = -1; let level = 0; let fence = false;
  const seen = new Map<string, number>();
  for (let i = 0; i < lines.length; i++) {
    if (/^```/.test(lines[i]!)) { fence = !fence; continue; }
    const m = !fence && /^(#{1,6})\s+(.*)$/.exec(lines[i]!);
    if (!m) continue;
    if (start >= 0 && m[1]!.length <= level) return lines.slice(start, i).join("\n");
    const base = m[2]!.trim().replace(/`/g, "").toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");
    const n = seen.get(base) ?? 0; seen.set(base, n + 1);
    if (start < 0 && (n ? `${base}-${n}` : base) === anchor) { start = i; level = m[1]!.length; }
  }
  return start >= 0 ? lines.slice(start).join("\n") : "";
}
const topicTable = () => {
  const s = section(readme, "how-north-works");
  const table = s.split("\n").filter((l) => /^\| \[/.test(l));
  return table.map((l) => /^\| \[([^\]]+)\]\(#([^)]+)\)/.exec(l)!).map((m) => ({ name: m[1]!, anchor: m[2]! }));
};

describe("README know-how (slice 94)", () => {
  it("Scenario: Every topic in the README's top table opens its own section", () => {
    const topics = topicTable();
    expect(topics.map((t) => t.name)).toEqual(["Data", "Windows and plans", "Goals and habits", "Money and forecast", "Trips and Schengen", "Email",
      "Sync and devices", "Keys", "Notifications", "Assistant", "Backup and restore", "Wipe and delete"]);
    // The table sits before anything else in the README, so Data is one tap from the top.
    expect(readme.indexOf("## How NORTH works")).toBeLessThan(readme.indexOf("## How NORTH is built"));
    expect(topics[0]!.anchor).toBe("data-lifecycle");
    for (const t of topics) {
      const s = section(readme, t.anchor);
      expect(s, `${t.name}: no section #${t.anchor}`).not.toBe("");
      expect(s, `${t.name}: no flow diagram`).toMatch(/```mermaid\n/);
      expect(s, `${t.name}: no stored / read / used / remove table`).toMatch(/^\|[^\n]*\| Stored \| Read \| Used \| Remove \|$/m);
    }
    // The screens table names today's tabs (Workspace was retired in slice 93).
    const screens = section(readme, "screens");
    for (const s of ["Compass", "Goals and habits", "Plan", "Forecast", "Settings"]) expect(screens).toMatch(new RegExp(`^\\| ${s} \\|`, "m"));
    expect(screens).not.toMatch(/Workspace/);
  });

  it("Scenario: A README link to a missing heading or file fails the build", () => {
    const own = anchors(readme);
    // The topic, screen and lifecycle tables link into the README's own sections and into docs/data-flow.md.
    expect(links(readme).filter((h) => h.startsWith("#")).length).toBeGreaterThanOrEqual(30);
    expect(links(readme).filter((h) => h.startsWith("docs/data-flow.md#")).length).toBeGreaterThanOrEqual(2);
    const broken: string[] = [];
    for (const href of links(readme)) {
      if (/^(https?:|mailto:)/.test(href)) continue;
      const [file, hash] = href.split("#") as [string, string | undefined];
      if (!file) { if (!own.has(hash!)) broken.push(href); continue; }
      const path = resolve(root, file);
      if (!existsSync(path)) { broken.push(href); continue; }
      if (hash && file.endsWith(".md") && !anchors(readFileSync(path, "utf8")).has(hash)) broken.push(href);
    }
    expect(broken).toEqual([]);
    // The checker itself catches a stale link.
    const stale = "[Data](#data-flow-old)";
    expect(links(stale).filter((h) => h.startsWith("#") && !own.has(h.slice(1)))).toEqual(["#data-flow-old"]);
  });

  it("Scenario: The README uses synthetic examples only", () => {
    expect(section(readme, "how-north-works")).toMatch(/Examples use synthetic values only\./);
    const emails = [...readme.matchAll(/[\w.+-]+@[\w-]+\.[\w.]+/g)].map((m) => m[0]);
    expect(emails.filter((e) => !/@(example\.com|anthropic\.com)$/.test(e))).toEqual([]);
    expect(readme).not.toMatch(/\b(sk-[A-Za-z0-9]{10,}|re_[A-Za-z0-9]{16,}|mongodb(\+srv)?:\/\/[^\s)]*@)/);
  });
});
