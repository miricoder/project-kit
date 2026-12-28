import { useEffect } from "react";
import { localStamp, planSnapshot, pushNudges, defaultRoutine, payTargets, stayTarget, windowPresence, type AlertTarget, type Proposal } from "@north/domain";
import { allPresence } from "./derive.ts";
import type { Workspace } from "@north/test-fixtures";
import { todayISO } from "./time.ts";

/** NORTH's server on Vercel (slice 33): push notifications while NORTH is closed and the Claude connector. */
export interface CloudStatus { redis: boolean; qstash: boolean; keys: boolean; vapidPublicKey: string | null }

const offline = () => typeof navigator !== "undefined" && navigator.onLine === false;

export async function cloudStatus(): Promise<CloudStatus | null> {
  if (offline()) return null;
  try {
    const r = await fetch("/n/status", { cache: "no-store" });
    if (!r.ok) return null;
    const j = (await r.json()) as CloudStatus;
    return typeof j.redis === "boolean" ? j : null;
  } catch { return null; }
}

export async function cloudCall<T = Record<string, unknown>>(key: string, path: string, body?: unknown): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  if (offline()) return { ok: false, status: 0, data: { error: "You are offline. NORTH will try again when you are back online." } as T & { error?: string } };
  try {
    const r = await fetch(`/n/${path}`, {
      method: body === undefined ? "GET" : "POST", cache: "no-store",
      headers: { Authorization: `Bearer ${key}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = (await r.json().catch(() => ({}))) as T & { error?: string };
    return { ok: r.ok, status: r.status, data };
  } catch { return { ok: false, status: 0, data: { error: "NORTH's server could not be reached." } as T & { error?: string } }; }
}

const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** New keys made on this device: the VAPID pair for push and the NORTH key (also Claude's sign-in password). */
export async function createKeys(): Promise<{ VAPID_PUBLIC_KEY: string; VAPID_PRIVATE_KEY: string; NORTH_CONNECTOR_PASSWORD: string }> {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const pub = new Uint8Array([4, ...unb64u(jwk.x!), ...unb64u(jwk.y!)]);
  const raw = crypto.getRandomValues(new Uint8Array(20));
  const pw = Array.from(raw, (b) => ALPHABET[b % 32]).join("").match(/.{4}/g)!.join("-");
  return { VAPID_PUBLIC_KEY: b64u(pub), VAPID_PRIVATE_KEY: jwk.d!, NORTH_CONNECTOR_PASSWORD: pw };
}

export function pushSupported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** Asks to notify, subscribes this device to push with NORTH's public key and registers it with the server. */
export async function enablePush(key: string, vapidPublicKey: string): Promise<string | null> {
  if (!pushSupported()) return "This browser cannot get notifications from NORTH. On iPhone, open NORTH from its Home Screen icon (iOS 16.4 or later).";
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return "Notifications are not allowed. On iPhone: Settings → Notifications → NORTH → Allow Notifications.";
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    const want = unb64u(vapidPublicKey);
    const have = sub?.options.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
    if (sub && (!have || have.length !== want.length || have.some((b, i) => b !== want[i]))) { await sub.unsubscribe(); sub = null; }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want });
    const r = await cloudCall(key, "push/subscribe", { subscription: sub.toJSON() });
    return r.ok ? null : r.data.error ?? "NORTH's server did not accept this device.";
  } catch { return "This device could not subscribe to notifications. Close NORTH fully, open it from the Home Screen icon and try again."; }
}

export async function disablePush(key: string): Promise<void> {
  try {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (sub) { await cloudCall(key, "push/unsubscribe", { endpoint: sub.endpoint }); await sub.unsubscribe(); }
  } catch { /* the server forgets it when a push bounces */ }
}

/** Sends the reminder schedule and the plan snapshot whenever plans, goals, windows or the routine change. */
export function useCloudSync(ws: Workspace | null) {
  const cloud = ws?.cloud, items = ws?.planItems, goals = ws?.goals, windows = ws?.windows, routines = ws?.routines, trips = ws?.trips, presence = ws?.presence, pays = ws?.cardPayments;
  useEffect(() => {
    if (!cloud?.key) return;
    const t = setTimeout(() => {
      if (cloud.push) {
        const now = localStamp(new Date()), day = now.slice(0, 10);
        // Slice 128: the "Still there?" reminders before a Schengen stay ends.
        let stay: AlertTarget | null = null;
        try { stay = ws ? stayTarget([...allPresence(ws), ...windowPresence(windows ?? [], day)], day) : null; } catch { stay = null; }
        // Slice 131: card payment reminders, the day before and on the day.
        const more = [...(stay ? [stay] : []), ...(ws ? payTargets(ws.cardPayments ?? [], ws.accounts, day) : [])];
        const list = pushNudges(items ?? [], goals ?? [], windows ?? [], now, 30, more).map((n) => ({ ...n, at: new Date(n.at).getTime() }));
        void cloudCall(cloud.key, "push/nudges", { nudges: list });
      }
      if (cloud.share !== false) {
        void cloudCall(cloud.key, "plan/sync", { snapshot: planSnapshot(routines?.[0] ?? defaultRoutine(), windows ?? [], items ?? [], todayISO(), new Date().toISOString()) });
      }
    }, 2000);
    return () => clearTimeout(t);
  }, [cloud, items, goals, windows, routines, trips, presence, pays]);
}

export async function fetchProposals(key: string): Promise<Proposal[]> {
  const r = await cloudCall<{ proposals?: Proposal[] }>(key, "plan/proposals");
  return r.ok && Array.isArray(r.data.proposals) ? r.data.proposals : [];
}
export const dismissProposal = (key: string, id: string) => cloudCall(key, "plan/dismiss", { id });
