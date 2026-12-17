import { useState } from "react";
import { ACTION_MAX, actionCount, addActions, editAction, removeAction, toggleAction, type ActionItem } from "@north/domain";
import { Modal } from "./ui.tsx";

/**
 * Slice 77: action items as a checklist. Tick, tap to edit, ✕ to remove, and add one or a pasted list
 * (one item per line). Every change goes straight to onChange.
 */
export function ActionList({ list, onChange, name }: { list: readonly ActionItem[]; onChange: (next: ActionItem[]) => void; name: string }) {
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const add = () => { if (!text.trim()) return; onChange(addActions(list, text, new Date().toISOString(), () => crypto.randomUUID())); setText(""); };
  const saveEdit = () => { if (editing) onChange(editAction(list, editing.id, editing.text)); setEditing(null); };
  return (
    <div className="action-items" data-testid="action-list">
      {list.length > 0 && <ul className="action-rows">{list.map((a) => (
        <li key={a.id} className={`action-row${a.done ? " done" : ""}`} data-testid="action-item">
          <input type="checkbox" checked={!!a.done} onChange={() => onChange(toggleAction(list, a.id))} aria-label={`${a.text} done`} />
          {editing?.id === a.id
            ? <input className="action-edit input" data-autofocus value={editing.text} maxLength={ACTION_MAX} aria-label={`Edit ${a.text}`} data-testid="action-edit"
              onChange={(e) => setEditing({ id: a.id, text: e.target.value })} onBlur={saveEdit}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); saveEdit(); } if (e.key === "Escape") { e.stopPropagation(); setEditing(null); } }} />
            : <button type="button" className="action-text" onClick={() => setEditing({ id: a.id, text: a.text })} aria-label={`Edit ${a.text}`}>{a.text}</button>}
          <button type="button" className="btn ghost action-del" onClick={() => onChange(removeAction(list, a.id))} aria-label={`Remove ${a.text}`}>✕</button>
        </li>))}</ul>}
      <div className="action-add">
        <textarea className="input" rows={1} value={text} maxLength={5000} placeholder={list.length ? "Add another" : `Add an action item for ${name}`} aria-label={`New action item for ${name}`} data-testid="action-add-text"
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); add(); } }} />
        <button type="button" className="btn" data-testid="action-add" disabled={!text.trim()} onClick={add}>Add</button>
      </div>
    </div>
  );
}

/** "📝 2/5" — open items of all, for chips. */
export const actionsLabel = (list: readonly ActionItem[] | undefined) => {
  const c = actionCount(list);
  return c.total ? `📝 ${c.open}/${c.total}` : "📝 Actions";
};

/** The quick view: a plan's or window's action items, over whatever you are looking at. */
export function ActionsQuick({ title, sub, list, onChange, onClose }: { title: string; sub?: string; list: readonly ActionItem[]; onChange: (next: ActionItem[]) => void; onClose: () => void }) {
  const c = actionCount(list);
  return (
    <Modal open onClose={onClose} title={title}>
      <div className="grid" style={{ gap: 8 }} data-testid="actions-quick">
        <p className="small muted" style={{ margin: 0 }} data-testid="actions-sum">{sub ? `${sub} · ` : ""}{c.total ? `${c.open} of ${c.total} action item${c.total === 1 ? "" : "s"} open` : "No action items yet. Jot down what to bring up or do."}</p>
        <ActionList list={list} onChange={onChange} name={title} />
      </div>
    </Modal>
  );
}
