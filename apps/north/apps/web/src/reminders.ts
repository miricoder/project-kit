import { useEffect, useRef } from "react";
import { clockTarget, localStamp, nudgesDue, payTargets, stayTarget, windowPresence, windowTarget, type AlertTarget } from "@north/domain";
import { allPresence } from "./derive.ts";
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
  const trips = ws?.trips, presence = ws?.presence, pays = ws?.cardPayments;
  useEffect(() => {
    if ((!items && !goals && !pays?.length) || server) { since.current = null; return; }
    // Reminders that came due before NORTH opened are listed on Today, not re-notified.
    if (!since.current) since.current = localStamp(new Date());
    const check = () => {
      const now = localStamp(new Date());
      const extra = [...(windows ?? []).map((w) => windowTarget(w, items ?? [])), ...(windows ?? []).map((w) => clockTarget(w, ws?.routines?.[0]?.clockRemind !== false))].filter((t): t is AlertTarget => !!t);
      // Slice 128: "Still there?" 1 month, 1 week and 2 days before a Schengen stay ends.
      if (ws) { try { const st = stayTarget([...allPresence(ws), ...windowPresence(windows ?? [], now.slice(0, 10))], now.slice(0, 10)); if (st) extra.push(st); } catch { /* no stay */ } }
      // Slice 131: a card payment, the day before and on the day.
      if (ws?.cardPayments?.length) extra.push(...payTargets(ws.cardPayments, ws.accounts, now.slice(0, 10)));
      for (const n of nudgesDue(items ?? [], goals ?? [], since.current!, now, extra)) {
        if (sent.current.has(n.key)) continue;
        sent.current.add(n.key);
        void notify(n.title, `${n.body}\n${n.motivation}`, n.key, n.route);
      }
    };
    check();
    const t = setInterval(check, 20_000);
    return () => clearInterval(t);
  }, [items, goals, windows, server, trips, presence, pays]);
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
