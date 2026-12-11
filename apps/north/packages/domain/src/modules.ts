/** Custom Workspace modules are typed data, never code (spec §03). */
export const FIELD_TYPES = ["text", "number", "money", "date", "select", "checkbox"] as const;
export const WIDGETS = ["table", "metric", "timeline", "checklist"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];
export type Widget = (typeof WIDGETS)[number];
export interface ModuleField { key: string; label: string; type: FieldType; options?: string[] }
export interface CustomModule {
  id: string; name: string; description?: string; fields: ModuleField[]; widgets: Widget[];
  pinned: boolean; records: Array<Record<string, string | number | boolean>>; schemaVersion: 1; createdAt: string;
}

const ACTIVE = /<\s*\/?\s*(script|iframe|object|embed|svg|img|style|link|meta)\b|javascript:|data:text\/html|\bon[a-z]+\s*=|\{\{|\$\{|<%/i;
const MAX = { name: 60, description: 280, label: 40, fields: 20, options: 20, records: 2000, value: 500 };

export function isActiveContent(s: string): boolean { return ACTIVE.test(s); }

function cleanText(v: unknown, what: string, max: number, errors: string[]): string {
  if (typeof v !== "string") { errors.push(`${what} must be text`); return ""; }
  const s = v.trim();
  if (!s) errors.push(`${what} is required`);
  if (s.length > max) errors.push(`${what} is longer than ${max} characters`);
  if (isActiveContent(s)) errors.push(`${what} contains executable or markup content, which modules do not allow`);
  return s;
}

export type ModuleDraft = { name: unknown; description?: unknown; fields: unknown; widgets: unknown; pinned?: unknown };

export function validateModule(draft: ModuleDraft): { ok: true; value: Omit<CustomModule, "id" | "records" | "createdAt"> } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const allowed = new Set(["name", "description", "fields", "widgets", "pinned"]);
  for (const k of Object.keys(draft)) if (!allowed.has(k)) errors.push(`unknown property ${k}`);
  const name = cleanText(draft.name, "Module name", MAX.name, errors);
  const description = draft.description === undefined || draft.description === "" ? undefined
    : cleanText(draft.description, "Description", MAX.description, errors);
  const fields: ModuleField[] = [];
  if (!Array.isArray(draft.fields) || draft.fields.length === 0) errors.push("a module needs at least one field");
  else if (draft.fields.length > MAX.fields) errors.push(`at most ${MAX.fields} fields`);
  else draft.fields.forEach((f: unknown, i) => {
    const o = (f ?? {}) as Record<string, unknown>;
    for (const k of Object.keys(o)) if (!["key", "label", "type", "options"].includes(k)) errors.push(`field ${i + 1}: unknown property ${k}`);
    const label = cleanText(o.label, `Field ${i + 1} label`, MAX.label, errors);
    const type = o.type as FieldType;
    if (!FIELD_TYPES.includes(type)) errors.push(`field ${i + 1}: type must be one of ${FIELD_TYPES.join(", ")}`);
    const key = (typeof o.key === "string" && o.key) || label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || `f${i + 1}`;
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(key)) errors.push(`field ${i + 1}: key must be lowercase letters, digits or _`);
    let options: string[] | undefined;
    if (type === "select") {
      if (!Array.isArray(o.options) || !o.options.length || o.options.length > MAX.options) errors.push(`field ${i + 1}: select needs 1–${MAX.options} options`);
      else options = o.options.map((x, j) => cleanText(x, `field ${i + 1} option ${j + 1}`, MAX.label, errors));
    }
    fields.push({ key, label, type, ...(options ? { options } : {}) });
  });
  if (new Set(fields.map((f) => f.key)).size !== fields.length) errors.push("field keys must be unique");
  const widgets = Array.isArray(draft.widgets) ? draft.widgets : [];
  if (!widgets.length) errors.push("choose at least one widget");
  for (const w of widgets) if (!WIDGETS.includes(w as Widget)) errors.push(`widget ${String(w)} is not allowed`);
  if (draft.pinned !== undefined && typeof draft.pinned !== "boolean") errors.push("pinned must be true or false");
  if (errors.length) return { ok: false, errors };
  return { ok: true, value: { name, ...(description ? { description } : {}), fields, widgets: widgets as Widget[], pinned: Boolean(draft.pinned), schemaVersion: 1 } };
}

export function validateRecord(mod: CustomModule, input: Record<string, unknown>): { ok: true; value: Record<string, string | number | boolean> } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const out: Record<string, string | number | boolean> = {};
  for (const k of Object.keys(input)) if (!mod.fields.some((f) => f.key === k)) errors.push(`unknown field ${k}`);
  for (const f of mod.fields) {
    const v = input[f.key];
    if (v === undefined || v === "") continue;
    if (f.type === "checkbox") { out[f.key] = v === true || v === "true" || v === "on"; continue; }
    if (f.type === "number" || f.type === "money") {
      const n = Number(v);
      if (!Number.isFinite(n)) errors.push(`${f.label} must be a number`);
      else out[f.key] = f.type === "money" ? Math.round(n * 100) : n;
      continue;
    }
    const s = String(v).trim();
    if (s.length > MAX.value) errors.push(`${f.label} is too long`);
    if (isActiveContent(s)) errors.push(`${f.label} contains executable or markup content`);
    if (f.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(s)) errors.push(`${f.label} must be a date`);
    if (f.type === "select" && !f.options?.includes(s)) errors.push(`${f.label} must be one of the options`);
    out[f.key] = s;
  }
  if (mod.records.length >= MAX.records) errors.push("this module is full");
  return errors.length ? { ok: false, errors } : { ok: true, value: out };
}
