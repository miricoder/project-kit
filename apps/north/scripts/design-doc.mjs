#!/usr/bin/env node
/**
 * Builds the NORTH design document from one source, docs/design/model.json:
 *   docs/design/README.md      — renders on GitHub (Mermaid diagrams, process index, catalogs)
 *   docs/design/explorer.html  — the interactive map: point at a process or a system to see its flow
 * Run: node scripts/design-doc.mjs          (write both files)
 *      node scripts/design-doc.mjs --check  (exit 1 if either file is out of date; used by the tests)
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = "https://github.com/miricoder/project-kit/blob/north/apps/north/";

export function load(root = ROOT) {
  const model = JSON.parse(readFileSync(join(root, "docs/design/model.json"), "utf8"));
  const adr = Object.fromEntries(readdirSync(join(root, "docs/adr")).filter((f) => /^\d{4}-/.test(f)).map((f) => [f.slice(0, 4), f]));
  return { model, adr };
}

const sys = (m, id) => m.systems.find((s) => s.id === id);
const flowSystems = (f) => [...new Set(f.steps.flatMap(([a, b]) => [a, b]))];
/** GitHub heading anchors: lower case, punctuation dropped, each space a hyphen. */
const slug = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").replace(/\s/g, "-");
const clean = (s) => String(s).replace(/[;#"]/g, (c) => (c === ";" ? "," : c === "#" ? "no." : "'"));
const BADGE = { retired: "⏹️", live: "🟢", done: "✅", ready: "🟡", optional: "⚪", pending: "🟠", blocked: "🟠", waived: "⏭️", "not-started": "⚫" };
const st = (m, k) => `${BADGE[k] ?? ""} ${m.statuses[k].label}`;

export function readme({ model: m, adr }) {
  const L = [];
  const flowNames = new Set(m.flows.map((f) => slug(f.name)));
  const sysAnchor = (n) => slug(n) + (flowNames.has(slug(n)) ? "-1" : "");
  const counts = Object.keys(m.statuses).map((k) => [k, m.flows.filter((f) => f.status === k).length]).filter(([, n]) => n);
  L.push(`# ${m.title}`, "");
  L.push(`> **Status as of ${m.asOf} (${m.build}).** ${m.flows.length} processes across ${m.systems.length} systems: ${counts.map(([k, n]) => `${n} ${m.statuses[k].label.toLowerCase()}`).join(", ")}.`);
  L.push(`> Generated from [\`model.json\`](model.json) by \`scripts/design-doc.mjs\`; a test fails if this page and the model disagree.`, "");
  L.push("**How to read this on GitHub:** pick a process in the index below to jump to its end-to-end flow (sequence diagram, systems, inputs, outputs, result, status and setup). Every system is in the [catalog](#systems-catalog). For the hover version, where pointing at a process or a system lights up its path on the map, open [`explorer.html`](explorer.html) (download it, or use the link in the pull request / chat).", "");
  L.push("**Status key:** " + Object.keys(m.statuses).map((k) => `${st(m, k)} = ${m.statuses[k].meaning}`).join(" · "), "");
  L.push("## Contents", "", "1. [System map](#system-map)", "2. [Process index](#process-index)", "3. [Processes, end to end](#processes-end-to-end)", "4. [Systems catalog](#systems-catalog)", "5. [How Project Kit built NORTH](#how-project-kit-built-north)", "6. [Related documents](#related-documents)", "");

  // System map
  L.push("## System map", "", "The main links between systems. Dotted: built but not set up, or waiting for you. Each process below draws its own complete path.", "", "```mermaid", "flowchart TB");
  for (const z of m.zones) {
    L.push(`  subgraph ${z.id}["${clean(z.name)}"]`);
    for (const s of m.systems.filter((x) => x.zone === z.id)) L.push(`    ${s.id}["${clean(s.name)}"]:::${s.status.replace("-", "")}`);
    L.push("  end");
  }
  for (const [a, b, label, kind] of m.backbone) L.push(`  ${a} ${kind === "dotted" ? "-.->" : "-->"}|${clean(label)}| ${b}`);
  L.push("  classDef live fill:#e7f6ec,stroke:#1f8a4c,color:#0b2e19", "  classDef ready fill:#fff6db,stroke:#b8860b,color:#3d2c00", "  classDef optional fill:#f1f1f1,stroke:#9a9a9a,color:#444,stroke-dasharray:4 3", "  classDef pending fill:#ffe9d6,stroke:#c25e00,color:#3d1d00", "```", "");

  // Index
  L.push("## Process index", "", "| Process | Status | Systems it touches | Needs from you |", "|---|---|---|---|");
  for (const g of m.groups) {
    L.push(`| **${g.name}** | | | |`);
    for (const f of m.flows.filter((x) => x.group === g.id)) L.push(`| [${f.name}](#${slug(f.name)}) | ${st(m, f.status)} | ${flowSystems(f).map((id) => sys(m, id).name).join(", ")} | ${f.setup} |`);
  }
  L.push("");

  // Processes
  L.push("## Processes, end to end", "");
  for (const g of m.groups) {
    L.push(`### ${g.name}`, "");
    for (const f of m.flows.filter((x) => x.group === g.id)) {
      L.push(`#### ${f.name}`, "", `**Status:** ${st(m, f.status)} · **Why:** ${f.why}`, "");
      L.push("```mermaid", "sequenceDiagram", "  autonumber");
      for (const id of flowSystems(f)) L.push(`  participant ${id} as ${clean(sys(m, id).name)}`);
      for (const [a, b, label] of f.steps) L.push(`  ${a}->>${b}: ${clean(label)}`);
      L.push("```", "");
      L.push("| | |", "|---|---|");
      L.push(`| **Systems** | ${flowSystems(f).map((id) => `[${sys(m, id).name}](#${sysAnchor(sys(m, id).name)})`).join(" → ")} |`);
      L.push(`| **Inputs** | ${f.inputs.join("; ")} |`, `| **Outputs** | ${f.outputs.join("; ")} |`, `| **End result** | ${f.result} |`, `| **Setup** | ${f.setup} |`);
      if (f.slices.length) L.push(`| **Built in** | slice${f.slices.length > 1 ? "s" : ""} ${f.slices.join(", ")} ([backlog](../backlog.md)) |`);
      if (f.adr.length) L.push(`| **Decisions** | ${f.adr.map((n) => (adr[n] ? `[ADR-${n}](../adr/${adr[n]})` : `ADR-${n}`)).join(", ")} |`);
      if (f.tests.length) L.push(`| **Proven by** | ${f.tests.map((t) => (t === "all" ? "the whole suite" : `[\`${t}\`](../../${t})`)).join(", ")} |`);
      L.push("", "[↑ Process index](#process-index)", "");
    }
  }

  // Systems
  L.push("## Systems catalog", "");
  for (const z of m.zones) {
    L.push(`### ${z.name}`, "", z.note, "");
    for (const s of m.systems.filter((x) => x.zone === z.id)) {
      const used = m.flows.filter((f) => flowSystems(f).includes(s.id));
      L.push(`#### ${s.name}`, "", `**Status:** ${st(m, s.status)}`, "", s.what, "");
      L.push("<details><summary>Code, data, setup and the processes that use it</summary>", "");
      L.push(`- **Code:** \`${s.code}\``, `- **Holds:** ${s.holds}`, `- **Setup:** ${s.setup}`, `- **Used by:** ${used.map((f) => `[${f.name}](#${slug(f.name)})`).join(", ") || "—"}`, "", "</details>", "");
    }
  }

  // Project Kit
  const pk = m.projectKit, usedSkills = pk.skills.filter((s) => s.used);
  L.push("## How Project Kit built NORTH", "");
  L.push(`NORTH was built with Project Kit, the Claude Code plugin that lives in this same repository. Project Kit runs a product through phases, and its \`pk\` launcher decides when each phase or build slice is finished; the model cannot mark its own work done. **${usedSkills.length} of ${pk.skills.length} skills were used.** Phases through build are complete, the judge panel was waived by you, and the release gates (test, security, launch) have not run yet.`, "");
  L.push("```mermaid", "flowchart LR");
  pk.phases.forEach((p, i) => L.push(`  p${i}["${p.id}"]:::${p.status.replace("-", "")}`));
  pk.phases.slice(1).forEach((_, i) => L.push(`  p${i} --> p${i + 1}`));
  L.push("  classDef live fill:#e7f6ec,stroke:#1f8a4c,color:#0b2e19", "  classDef done fill:#e7f6ec,stroke:#1f8a4c,color:#0b2e19", "  classDef waived fill:#eef0ff,stroke:#5b63c9,color:#1d2160,stroke-dasharray:4 3", "  classDef pending fill:#ffe9d6,stroke:#c25e00,color:#3d1d00", "  classDef blocked fill:#ffe9d6,stroke:#c25e00,color:#3d1d00", "  classDef notstarted fill:#f1f1f1,stroke:#9a9a9a,color:#444", "```", "");
  L.push("| Phase | Status | What happened |", "|---|---|---|");
  for (const p of pk.phases) L.push(`| \`/${p.id}\` | ${st(m, p.status)} | ${p.note} |`);
  L.push("", "| Skill | Used for NORTH | How |", "|---|---|---|");
  for (const s of pk.skills) L.push(`| \`/${s.name}\` | ${s.used ? "Yes" : "No"} | ${s.how} |`);
  L.push("", "**What the gates enforced.** Every one of the 38 slices was opened with `pk slice start N` and closed with `pk slice done N`, which runs the typecheck, the web build, unit and server tests, the phone-size end-to-end suite and `npm audit`, and refuses to close the slice on any failure. Acceptance scenarios in [`acceptance.feature`](../acceptance.feature) are named in tests; [`traceability.md`](../traceability.md) maps them.", "");
  L.push("**What has not been enforced yet.** The live site is the Vercel staging target and updates on every push to `north`, outside `pk ship`; only one deploy is recorded in `pipeline.json`. `/test`, `/security` and `/launch` have not run, so there is no tagged release, no recorded secret scan of the history and no rollback drill against production. Running them is the next Project Kit step.", "");

  L.push("## Related documents", "");
  L.push("- [`architecture.md`](../architecture.md): keys and trust, what is stored where, every server route, failure behaviour", "- [`spec.md`](../spec.md) and [`acceptance.feature`](../acceptance.feature): requirements and executable scenarios", "- [`backlog.md`](../backlog.md): the 38 slices", "- [`adr/`](../adr/): the 21 decisions", "- [`runbooks/`](../runbooks/): deploy, Vercel, iPhone", "");
  return L.join("\n");
}

export function explorer({ model, adr }) {
  const data = JSON.stringify({ ...model, adr, repo: REPO }).replace(/</g, "\\u003c");
  return readFileSync(join(ROOT, "scripts/design-explorer.template.html"), "utf8").replace("/*__MODEL__*/null", data);
}

/** Problems with the model itself: unknown systems, missing code paths. */
export function problems({ model: m, adr }, root = ROOT) {
  const out = [];
  const ids = new Set(m.systems.map((s) => s.id));
  for (const f of m.flows) {
    for (const [a, b] of f.steps) for (const id of [a, b]) if (!ids.has(id)) out.push(`${f.id}: unknown system ${id}`);
    void 0;
    if (!m.groups.some((g) => g.id === f.group)) out.push(`${f.id}: unknown group ${f.group}`);
    if (!m.statuses[f.status]) out.push(`${f.id}: unknown status ${f.status}`);
    for (const n of f.adr) if (!adr[n]) out.push(`${f.id}: no ADR ${n}`);
    for (const t of f.tests) if (t !== "all" && !existsSync(join(root, t))) out.push(`${f.id}: no test path ${t}`);
  }
  for (const [a, b] of m.backbone) for (const id of [a, b]) if (!ids.has(id)) out.push(`backbone: unknown system ${id}`);
  for (const s of m.systems) if (!m.zones.some((z) => z.id === s.zone)) out.push(`${s.id}: unknown zone ${s.zone}`);
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const src = load();
  const bad = problems(src);
  if (bad.length) { console.error(bad.join("\n")); process.exit(1); }
  const files = { "docs/design/README.md": readme(src), "docs/design/explorer.html": explorer(src) };
  let stale = 0;
  for (const [p, body] of Object.entries(files)) {
    const path = join(ROOT, p);
    if (process.argv.includes("--check")) { if (!existsSync(path) || readFileSync(path, "utf8") !== body) { console.error(`${p} is out of date: run node scripts/design-doc.mjs`); stale++; } }
    else writeFileSync(path, body);
  }
  process.exit(stale ? 1 : 0);
}
