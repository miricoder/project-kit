// Web Push for NORTH (RFC 8291 message encryption, RFC 8292 VAPID), with Node's crypto only.
import { createCipheriv, createECDH, createHmac, createPrivateKey, randomBytes, sign } from "node:crypto";

export const b64u = (buf) => Buffer.from(buf).toString("base64url");
export const unb64u = (s) => Buffer.from(String(s ?? "").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_"), "base64url");
const hmac = (key, data) => createHmac("sha256", key).update(data).digest();
const ONE = Buffer.from([1]);

/** Encrypts a push payload for one subscription (aes128gcm, a single record). */
export function encryptPush(payload, p256dh, auth, opts = {}) {
  const uaPublic = unb64u(p256dh);
  const authSecret = unb64u(auth);
  if (uaPublic.length !== 65 || authSecret.length < 16) throw new Error("bad subscription keys");
  const ecdh = createECDH("prime256v1");
  if (opts.asPrivate) ecdh.setPrivateKey(opts.asPrivate); else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const shared = ecdh.computeSecret(uaPublic);
  const salt = opts.salt ?? randomBytes(16);
  const prkKey = hmac(authSecret, shared);
  const ikm = hmac(prkKey, Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic, ONE]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.concat([Buffer.from("Content-Encoding: aes128gcm\0"), ONE])).subarray(0, 16);
  const nonce = hmac(prk, Buffer.concat([Buffer.from("Content-Encoding: nonce\0"), ONE])).subarray(0, 12);
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const body = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, body]);
}

/** The VAPID Authorization header for a push endpoint, signed with the owner's key pair. */
export function vapidAuthorization(endpoint, publicKey, privateKey, subject, nowSec) {
  const pub = unb64u(publicKey);
  if (pub.length !== 65) throw new Error("bad VAPID public key");
  const head = b64u(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const claims = b64u(JSON.stringify({ aud: new URL(endpoint).origin, exp: nowSec + 3600, sub: subject }));
  const key = createPrivateKey({ key: { kty: "EC", crv: "P-256", x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)), d: String(privateKey).replace(/=+$/, "") }, format: "jwk" });
  const sig = sign("sha256", Buffer.from(`${head}.${claims}`), { key, dsaEncoding: "ieee-p1363" });
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${b64u(pub)}`;
}

/** Push services NORTH will deliver to (keeps the server from being pointed anywhere else). */
const PUSH_HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
export function validSubscription(s) {
  if (!s || typeof s !== "object" || typeof s.endpoint !== "string" || !s.keys) return false;
  let u;
  try { u = new URL(s.endpoint); } catch { return false; }
  if (u.protocol !== "https:" || !PUSH_HOSTS.some((r) => r.test(u.hostname))) return false;
  return unb64u(s.keys.p256dh).length === 65 && unb64u(s.keys.auth).length >= 16 && s.endpoint.length < 1024;
}

/** Sends one notification; returns the push service's status (404/410 mean the subscription is gone). */
export async function sendPush(fetchFn, sub, message, env, nowSec, ttl = 3600) {
  const res = await fetchFn(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: vapidAuthorization(sub.endpoint, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY, env.subject, nowSec),
      "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: String(ttl), Urgency: "high",
    },
    body: encryptPush(JSON.stringify(message), sub.keys.p256dh, sub.keys.auth),
  });
  return res.status;
}
