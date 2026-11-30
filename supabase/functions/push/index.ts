// Triplanner bildirim gönderici (Supabase Edge Function: "push")
// GET  -> uygulamanın abone olurken kullandığı açık anahtarı verir
// POST -> bekleyen bildirimleri (push_queue) gönderir. Veritabanı her yeni olayda bunu kendisi çağırır.
// Gizli bilgi kodda yok: VAPID_PUBLIC_KEY ve VAPID_PRIVATE_KEY Supabase'de "Secrets" olarak girilir.
import postgres from "npm:postgres@3.4.5";

const PUB = Deno.env.get("VAPID_PUBLIC_KEY") || "";
const PRIV = Deno.env.get("VAPID_PRIVATE_KEY") || "";
const SUBJECT = Deno.env.get("VAPID_SUBJECT") || "https://mirio-arch.github.io/triplanner/";
const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 2 });

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, authorization, apikey", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const enc = new TextEncoder();
type Bytes = Uint8Array<ArrayBuffer>;
type Sub = { endpoint: string; p256dh: string; auth: string };
const utf8 = (x: string): Bytes => enc.encode(x) as Bytes;

function b64u(buf: ArrayBuffer | Uint8Array<ArrayBufferLike>): string {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = ""; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unb64u(s: string): Bytes {
  const p = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(p); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function concat(...parts: Bytes[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, len: number): Promise<Bytes> {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
}

// RFC 8292: VAPID imzası
let signKey: CryptoKey | null = null;
async function vapidAuth(endpoint: string): Promise<string> {
  if (!signKey) {
    const raw = unb64u(PUB); // 0x04 || X || Y
    signKey = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: b64u(raw.slice(1, 33)), y: b64u(raw.slice(33, 65)), d: PRIV, ext: true },
      { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  }
  const head = b64u(utf8(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(utf8(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUBJECT })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signKey, utf8(head + "." + body));
  return "vapid t=" + head + "." + body + "." + b64u(sig) + ", k=" + PUB;
}

// RFC 8291: içerik şifreleme (aes128gcm)
export async function encrypt(p256dh: string, auth: string, payload: Bytes): Promise<Bytes> {
  const uaPublic = unb64u(p256dh), authSecret = unb64u(auth);
  const as = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(authSecret, shared, concat(utf8("WebPush: info\0"), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, utf8("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, utf8("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, concat(payload, new Uint8Array([2]))));
  return concat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([65]), asPublic, ct);
}

async function send(sub: Sub, msg: Record<string, string>): Promise<number> {
  const body = await encrypt(sub.p256dh, sub.auth, utf8(JSON.stringify(msg)));
  const r = await fetch(sub.endpoint, { method: "POST", body, headers: {
    Authorization: await vapidAuth(sub.endpoint), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "high" } });
  await r.body?.cancel();
  return r.status;
}

async function processQueue(): Promise<number> {
  let sent = 0;
  for (let round = 0; round < 4; round++) {
    const rows = await sql`select * from public.push_take(40)`;
    if (!rows.length) break;
    for (const row of rows) {
      const subs = await sql`select * from public.push_targets(${row.trip_id}, ${row.actor})` as unknown as Sub[];
      const msg = { title: row.title, body: row.body, url: row.url || "", tag: row.tag || "" };
      await Promise.all(subs.map(async (s) => {
        try {
          const st = await send(s, msg);
          if (st === 404 || st === 410) await sql`select public.push_drop(${s.endpoint})`;
          else if (st < 300) sent++;
        } catch (_) { /* bir cihaz başarısız olursa diğerleri yine gönderilir */ }
      }));
    }
  }
  return sent;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (!PUB || !PRIV) return new Response(JSON.stringify({ error: "VAPID anahtarları eksik" }), { status: 500, headers: { ...CORS, "Content-Type": "application/json" } });
  if (req.method === "GET") return new Response(JSON.stringify({ key: PUB }), { headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" } });
  try {
    const n = await processQueue();
    return new Response(JSON.stringify({ sent: n }), { headers: { ...CORS, "Content-Type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e && (e as Error).message || e) }), { status: 500, headers: { ...CORS, "Content-Type": "application/json" } });
  }
});
