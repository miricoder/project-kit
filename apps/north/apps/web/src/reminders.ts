import { useEffect, useRef } from "react";
import { clockTarget, localStamp, nudgesDue, windowTarget, type AlertTarget } from "@north/domain";
import type { Workspace } from "@north/test-fixtures";

/**
 * While NORTH is open, every reminder of a plan or goal (slice 30: several per deadline, each in
 * NORTH's wording) is shown as a notification when the owner allowed them; due plan reminders
 * also appear on Today. Once notifications from NORTH's server are on (slice 33), the server sends
 * them instead — open or closed — so they are not shown twice.
 */
export function useReminderAlerts(ws: Workspace | null) {
  const since = useRef<string | null>(null);
  const sent = useRef<Set<string>>(new Set());
  const items = ws?.planItems, goals = ws?.goals, windows = ws?.windows, server = !!ws?.cloud?.push;
  useEffect(() => {
    if ((!items && !goals) || server) { since.current = null; return; }
    // Reminders that came due before NORTH opened are listed on Today, not re-notified.
    if (!since.current) since.current = localStamp(new Date());
    const check = () => {
      const now = localStamp(new Date());
      const extra = [...(windows ?? []).map((w) => windowTarget(w, items ?? [])), ...(windows ?? []).map((w) => clockTarget(w, ws?.routines?.[0]?.clockRemind !== false))].filter((t): t is AlertTarget => !!t);
      for (const n of nudgesDue(items ?? [], goals ?? [], since.current!, now, extra)) {
        if (sent.current.has(n.key)) continue;
        sent.current.add(n.key);
        void notify(n.title, `${n.body}\n${n.motivation}`, n.key, n.route);
      }
    };
    check();
    const t = setInterval(check, 20_000);
    return () => clearInterval(t);
  }, [items, goals, windows, server]);
}

export function notificationsSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export async function notify(title: string, body: string, tag?: string, route?: string): Promise<void> {
  if (!notificationsSupported() || Notification.permission !== "granted") return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) { await reg.showNotification(title, { body, icon: "icon-192.png", badge: "icon-192.png", tag: tag ?? body.slice(0, 60), data: { route: route ?? "#/" } }); return; }
    // No service worker: tapping it still opens where it belongs (slice 57).
    const n = new Notification(title, { body });
    if (route) n.onclick = () => { try { window.focus(); location.hash = route; } catch { /* ignore */ } n.close(); };
  } catch { /* the reminder is still on Today */ }
}
