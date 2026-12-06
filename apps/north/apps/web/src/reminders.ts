import { useEffect, useRef } from "react";
import { dueReminders, localStamp } from "@north/domain";
import type { Workspace } from "@north/test-fixtures";

/**
 * While NORTH is open, a Plan reminder that comes due is shown as a notification (when the
 * owner allowed them) and always appears on Today. Notifications while the app is closed need
 * a push service and come in a later phase (proposal Phase 3).
 */
export function useReminderAlerts(ws: Workspace | null) {
  const seen = useRef<Set<string> | null>(null);
  const items = ws?.planItems;
  useEffect(() => {
    if (!items) { seen.current = null; return; }
    // Reminders already due when the workspace opens are listed on Today, not re-notified.
    if (!seen.current) seen.current = new Set(dueReminders(items, localStamp(new Date())).map((i) => i.id));
    const check = () => {
      for (const it of dueReminders(items, localStamp(new Date()))) {
        const key = `${it.id}@${it.remindAt}`;
        if (seen.current!.has(key) || seen.current!.has(it.id)) continue;
        seen.current!.add(key);
        void notify("NORTH reminder", it.text);
      }
    };
    check();
    const t = setInterval(check, 20_000);
    return () => clearInterval(t);
  }, [items]);
}

export function notificationsSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export async function notify(title: string, body: string): Promise<void> {
  if (!notificationsSupported() || Notification.permission !== "granted") return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) { await reg.showNotification(title, { body, icon: "icon-192.png", tag: body.slice(0, 60) }); return; }
    new Notification(title, { body });
  } catch { /* the reminder is still on Today */ }
}
