/**
 * Slice 77: action items on a plan or a window — the points to bring up, ideas and next steps jotted down
 * for it, shown as a checklist where the plan or window is. Notes written as lines turn into items.
 */
export interface ActionItem {
  id: string; text: string; done?: boolean; at: string;
  /** Slice 138: when it was ticked (on a store run, when it was bought). */
  doneAt?: string;
  /** Slice 138: on a store run, the price paid (or to pay), in cents. */
  priceMinor?: number;
  /** Slice 143: on a store run filled from a receipt, the line's purchase class and the receipt it came from. */
  cls?: string; receiptId?: string;
}
export const ACTION_MAX = 300, ACTIONS_MAX = 50;

const clean = (s: string) => s.replace(/[\u0000-\u0008\u000b-\u001f]/g, " ").trim().slice(0, ACTION_MAX);
/** One line of a note as an item: bullets, numbers and [ ] / [x] boxes are dropped ([x] means done). */
function lineItem(line: string): { text: string; done: boolean } | null {
  let t = line.trim(), done = false;
  t = t.replace(/^(?:[-*•–·]|\d{1,3}[.)])\s*/, "");
  const box = t.match(/^\[( |x|X|✓)?\]\s*/);
  if (box) { done = !!box[1] && box[1] !== " "; t = t.slice(box[0].length); }
  else if (/^[☐☑✅✓]\s*/.test(t)) { done = /^[☑✅✓]/.test(t); t = t.replace(/^[☐☑✅✓]\s*/, ""); }
  t = clean(t);
  return t ? { text: t, done } : null;
}

/** Add one or many items (a pasted list becomes one item per line). */
export function addActions(list: readonly ActionItem[] | undefined, text: string, at: string, id: () => string): ActionItem[] {
  const now = [...(list ?? [])];
  for (const line of text.split(/\r?\n/)) {
    const l = lineItem(line);
    if (l && now.length < ACTIONS_MAX) now.push({ id: id(), text: l.text, at, ...(l.done ? { done: true } : {}) });
  }
  return now;
}
/** Tick or untick. Unticking keeps the item's price (slice 138); ticking with a time keeps when. */
export const toggleAction = (list: readonly ActionItem[], id: string, at?: string): ActionItem[] =>
  list.map((a) => {
    if (a.id !== id) return a;
    if (a.done) { const { done: _d, doneAt: _t, ...rest } = a; return rest; }
    return { ...a, done: true, ...(at ? { doneAt: at } : {}) };
  });
export const removeAction = (list: readonly ActionItem[], id: string): ActionItem[] => list.filter((a) => a.id !== id);
export const editAction = (list: readonly ActionItem[], id: string, text: string): ActionItem[] => {
  const t = clean(text.replace(/\r?\n/g, " "));
  return t ? list.map((a) => (a.id === id ? { ...a, text: t } : a)) : removeAction(list, id);
};
/** "2 of 5" open, for chips. */
export function actionCount(list: readonly ActionItem[] | undefined): { open: number; total: number } {
  const l = list ?? [];
  return { open: l.filter((a) => !a.done).length, total: l.length };
}
/** As text for Reminders, Calendar and copies: ☐ open, ☑ done. */
export const actionsText = (list: readonly ActionItem[] | undefined) => (list ?? []).map((a) => `${a.done ? "☑" : "☐"} ${a.text}`).join("\n");
