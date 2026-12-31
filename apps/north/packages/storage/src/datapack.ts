/**
 * Slices 154–155 (FEAT-DS-001 PBI-3, PBI-4, PBI-5): the portable data pack. Each exported file
 * (Markdown, CSV, HTML report) is delivered as a locked file: a small self-contained HTML page that
 * holds the file encrypted with AES-256-GCM under a key derived from the owner's password
 * (PBKDF2-SHA256, 600 000 rounds). Opened in any browser it asks for the password and shows the file;
 * NORTH's Import opens the same files (or the zip of all three) and restores the data inside.
 * The password is never stored; nothing secret (NORTH key, email password) is ever in a pack.
 */
import { KDF_ITERATIONS } from "./crypto.ts";
import { syncable } from "./devicesync.ts";

export const PACK_FORMAT = "north-data-pack";
export const PACK_VERSION = 1;
export const PACK_MAX_BYTES = 40 * 1024 * 1024;
type Doc = Record<string, unknown>;

export interface PackFile { name: string; mime: string; content: string }
export interface PackPayload { format: typeof PACK_FORMAT; version: number; createdAt: string; app: "NORTH"; counts: Record<string, number>; file: PackFile; data: Doc }
export type PackRead = { ok: true; payload: PackPayload } | { ok: false; reason: string };

const enc = new TextEncoder(), dec = new TextDecoder();
const toB64 = (b: Uint8Array) => { let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream)).arrayBuffer());
}
async function packKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", enc.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** What goes into a pack: the synced collections only, never the NORTH key or other device secrets. */
export function packData(ws: Doc): Doc {
  const d = syncable(ws);
  delete d.cloud; delete d.assistant;
  return d;
}
export function packCounts(d: Doc): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(d)) if (Array.isArray(v)) out[k] = v.length;
  return out;
}

export function passwordStrength(p: string): { score: 0 | 1 | 2 | 3 | 4; label: string; ok: boolean } {
  if (!p) return { score: 0, label: "Enter a password", ok: false };
  let sets = 0;
  for (const re of [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/]) if (re.test(p)) sets++;
  const words = p.trim().split(/[\s\-_.]+/).filter((w) => w.length >= 3).length;
  let score = p.length >= 20 || (p.length >= 16 && sets >= 3) || words >= 4 ? 4 : p.length >= 14 && sets >= 2 ? 3 : p.length >= 12 ? 2 : p.length >= 8 ? 1 : 0;
  if (/^(.)\1+$/.test(p) || /^(password|123456|qwerty)/i.test(p)) score = 0;
  const label = ["Too weak", "Weak", "Fair", "Strong", "Very strong"][score];
  return { score: score as 0 | 1 | 2 | 3 | 4, label: label!, ok: score >= 3 };
}

/** A strong password shown once: five short words from a small list plus digits, about 60 bits. */
const WORDS = "amber anchor apple arrow aspen atlas bamboo basil beacon berry birch bison breeze brick cactus canyon cedar cherry cider cinder clover cobalt comet coral cotton crane cricket crystal dawn delta desert dune ember falcon fern fjord flint forest fossil galaxy garnet ginger glacier granite harbor hazel heron honey indigo iris island ivory jade jasmine juniper kayak kelp kiwi lagoon lantern lava lemon lilac linen lotus lunar maple marble meadow mesa mint mist monsoon moss nectar nimbus north oasis ocean olive onyx orbit orchid otter pebble pepper pine planet plum polar poppy prairie quartz quill raven reef ridge river robin saffron sage sequoia shell sierra slate spruce summit sunset tango thistle thunder tide timber topaz tulip tundra umber valley velvet violet walnut willow winter yarrow zephyr".split(" ");
export function generatePassword(): string {
  const r = crypto.getRandomValues(new Uint32Array(6));
  const w = [0, 1, 2, 3, 4].map((k) => WORDS[r[k]! % WORDS.length]!);
  return `${w.join("-")}-${String(r[5]! % 100).padStart(2, "0")}`;
}

export function packName(now: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `north-data-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}`;
}

interface Sealed { format: typeof PACK_FORMAT; version: number; kdf: { name: "PBKDF2-SHA256"; iterations: number; salt: string }; iv: string; ct: string; label: string }

/** Encrypts one file (with the full data) into a locked HTML page. */
export async function lockFile(file: PackFile, ws: Doc, password: string, createdAt: string, iterations = KDF_ITERATIONS): Promise<string> {
  if (!passwordStrength(password).ok) throw new Error("Use a stronger password (at least “Strong”).");
  const data = packData(ws);
  const payload: PackPayload = { format: PACK_FORMAT, version: PACK_VERSION, createdAt, app: "NORTH", counts: packCounts(data), file, data };
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const packed = await pipe(enc.encode(JSON.stringify(payload)), new CompressionStream("gzip"));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(`${PACK_FORMAT}|${PACK_VERSION}`) }, await packKey(password, salt, iterations), packed as BufferSource));
  const sealed: Sealed = { format: PACK_FORMAT, version: PACK_VERSION, kdf: { name: "PBKDF2-SHA256", iterations, salt: toB64(salt) }, iv: toB64(iv), ct: toB64(ct), label: file.name };
  return openerPage(sealed);
}

/** Reads a locked file (its HTML text) with the password. */
export async function unlockFile(text: string, password: string): Promise<PackRead> {
  const m = /<script type="application\/json" id="north-pack">([\s\S]*?)<\/script>/.exec(text);
  if (!m) return { ok: false, reason: "This is not a NORTH data file." };
  let s: Sealed;
  try { s = JSON.parse(m[1]!); } catch { return { ok: false, reason: "This NORTH data file is damaged." }; }
  if (s.format !== PACK_FORMAT || s.version !== PACK_VERSION || s.kdf?.name !== "PBKDF2-SHA256" || !(s.kdf.iterations >= 100_000)) return { ok: false, reason: "This NORTH data file is from a version NORTH can't read." };
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(s.iv) as BufferSource, additionalData: enc.encode(`${PACK_FORMAT}|${PACK_VERSION}`) }, await packKey(password, fromB64(s.kdf.salt), s.kdf.iterations), fromB64(s.ct) as BufferSource);
  } catch { return { ok: false, reason: "Wrong password, or the file was changed." }; }
  let payload: PackPayload;
  try { payload = JSON.parse(dec.decode(await pipe(new Uint8Array(plain), new DecompressionStream("gzip")))); } catch { return { ok: false, reason: "This NORTH data file is damaged." }; }
  if (payload.format !== PACK_FORMAT || !payload.data || typeof payload.data !== "object" || payload.data.schemaVersion !== 1) return { ok: false, reason: "The data inside is not in NORTH's format." };
  return { ok: true, payload };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** The self-contained opener: no network, no outside scripts; decrypts in the browser with Web Crypto. */
function openerPage(s: Sealed): string {
  const json = JSON.stringify(s).replace(/</g, "\\u003c");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; frame-src blob: data:; connect-src blob: data:">
<title>NORTH data · ${esc(s.label)} (locked)</title>
<style>body{font:16px/1.5 system-ui,sans-serif;margin:0;background:#0f1420;color:#e8ecf3}main{max-width:880px;margin:0 auto;padding:24px}
input,button{font:inherit;padding:10px 12px;border-radius:10px;border:1px solid #3a4558;background:#161d2b;color:inherit}button{background:#4f7cff;border-color:#4f7cff;color:#fff;cursor:pointer}
pre{white-space:pre-wrap;background:#161d2b;padding:12px;border-radius:10px;overflow:auto}iframe{width:100%;height:75vh;border:1px solid #3a4558;border-radius:10px;background:#fff}.m{color:#9aa8b8;font-size:14px}.e{color:#ff6b6b}</style></head>
<body><main><h1>NORTH data file</h1><p class="m">${esc(s.label)} · locked with AES-256. Type the password you chose when you exported it. Nothing leaves this page.</p>
<form id="f"><input id="p" type="password" autocomplete="off" aria-label="Password" placeholder="Password" required> <button>Open</button></form><p id="e" class="e" role="alert"></p><div id="out"></div>
<p class="m">To restore this data, open NORTH → Settings → Data storage → Import data package, and choose this file.</p></main>
<script type="application/json" id="north-pack">${json}</script>
<script>
(function(){var s=JSON.parse(document.getElementById("north-pack").textContent);var b=function(t){return Uint8Array.from(atob(t),function(c){return c.charCodeAt(0)})};
document.getElementById("f").onsubmit=async function(ev){ev.preventDefault();var e=document.getElementById("e");e.textContent="";
if(!window.crypto||!crypto.subtle||typeof DecompressionStream==="undefined"){e.textContent="This viewer can't unlock files. Open it in Chrome, Edge, Firefox or Safari on a computer, or import it into NORTH.";return}
try{var te=new TextEncoder();var base=await crypto.subtle.importKey("raw",te.encode(document.getElementById("p").value.normalize("NFKC")),"PBKDF2",false,["deriveKey"]);
var key=await crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",salt:b(s.kdf.salt),iterations:s.kdf.iterations},base,{name:"AES-GCM",length:256},false,["decrypt"]);
var plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:b(s.iv),additionalData:te.encode(s.format+"|"+s.version)},key,b(s.ct));
var txt=await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream("gzip"))).text();var p=JSON.parse(txt);document.getElementById("p").value="";
var out=document.getElementById("out");out.textContent="";var f=p.file;var a=document.createElement("a");a.href=URL.createObjectURL(new Blob([f.content],{type:f.mime}));a.download=f.name;a.textContent="Save "+f.name;out.appendChild(a);
if(f.mime==="text/html"){var fr=document.createElement("iframe");fr.setAttribute("sandbox","");fr.srcdoc=f.content;fr.title=f.name;out.appendChild(fr)}else{var pre=document.createElement("pre");pre.textContent=f.content;out.appendChild(pre)}
}catch(x){e.textContent="That password did not open this file."}};})();
</script></body></html>`;
}

// ---------------------------------------------------------------- zip (store only; the files inside are already compressed and encrypted)
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

export function zipFiles(files: Array<{ name: string; content: string }>, when = new Date()): Uint8Array {
  const dosTime = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
  const dosDate = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  const parts: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = enc.encode(f.content), crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, dosTime, true); h.setUint16(12, dosDate, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
    h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, dosTime, true); c.setUint16(14, dosDate, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
    c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const size = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0; for (const p of all) { out.set(p, at); at += p.length; }
  return out;
}

/** Reads a stored (uncompressed) zip, such as one NORTH made. */
export function unzipFiles(bytes: Uint8Array): Array<{ name: string; content: string }> | null {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: Array<{ name: string; content: string }> = [];
  let at = 0;
  while (at + 30 <= bytes.length && v.getUint32(at, true) === 0x04034b50) {
    const method = v.getUint16(at + 8, true), size = v.getUint32(at + 18, true), nameLen = v.getUint16(at + 26, true), extra = v.getUint16(at + 28, true);
    if (method !== 0) return null;
    const start = at + 30 + nameLen + extra;
    if (start + size > bytes.length) return null;
    out.push({ name: dec.decode(bytes.subarray(at + 30, at + 30 + nameLen)), content: dec.decode(bytes.subarray(start, start + size)) });
    at = start + size;
  }
  return out.length ? out : null;
}
