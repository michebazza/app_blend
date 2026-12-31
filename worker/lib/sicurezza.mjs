// Strumenti di sicurezza condivisi dal server (Cloudflare Workers).
// Usa solo funzioni standard del web (Web Crypto): niente moduli di Node.

// Impostazioni del sito: arrivano dalle variabili e dai segreti di Cloudflare a ogni richiesta
export const ENV = {};
const ENV_KEYS = ["AXERVE_SHOP_LOGIN", "AXERVE_API_KEY", "AXERVE_ENV", "BLEND_SIGNING_KEY", "BLEND_GESTIONE_PIN", "SITE_URL"];
export function useEnv(env) {
  for (const k of ENV_KEYS) ENV[k] = typeof env[k] === "string" ? env[k] : "";
  ENV.KV = env.BLEND_KV && typeof env.BLEND_KV.get === "function" ? env.BLEND_KV : null;     // scontrini, copia degli esauriti
  ENV.DB = env.BLEND_DB && typeof env.BLEND_DB.prepare === "function" ? env.BLEND_DB : null;  // esauriti e statistiche anonime
  ENV.LIMITS = env;                                                                           // limitatori di richieste (RL_…)
}

// ---------- Risposte ----------
const HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "same-origin"
};
export const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: HEADERS });

// Pagine piccole fatte dal server (scontrino e suoi avvisi): le legge il personale del locale
export const PAGE_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow"
};
export const esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const notice = (title, lines, status) => new Response(
  `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>` +
  `<body style="font-family:system-ui,sans-serif;max-width:30rem;margin:3rem auto;padding:0 1.2rem;line-height:1.5;color:#1f2421">` +
  `<h1 style="font-size:1.3rem">${esc(title)}</h1>${lines.map(t => `<p>${esc(t)}</p>`).join("")}</body></html>`,
  { status, headers: PAGE_HEADERS });

// Proprietà "vera" di un oggetto: esclude i nomi nascosti come constructor, toString, __proto__
export const has = (obj, key) => typeof key === "string" && Object.prototype.hasOwnProperty.call(obj, key);

// ---------- Limiti di richieste ----------
// Chi chiama: l'indirizzo IP. Con IPv6 un solo collegamento ha miliardi di indirizzi e potrebbe cambiarlo a ogni
// tentativo: si conta la rete (le prime 4 parti), che è una per collegamento.
export function clientKey(req) {
  const ip = req.headers.get("cf-connecting-ip") || "sconosciuto";
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [head, tail] = ip.toLowerCase().split("::");
  const a = head ? head.split(":") : [];
  if (tail !== undefined) { const b = tail ? tail.split(":") : []; while (a.length + b.length < 8) a.push("0"); a.push(...b); }
  return a.slice(0, 4).map(x => x.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}
// true se la richiesta rientra nel limite (i numeri sono in wrangler.jsonc)
export async function underLimit(name, key) {
  const l = ENV.LIMITS && ENV.LIMITS[name];
  if (!l || typeof l.limit !== "function") { console.warn("Limitatore " + name + " non collegato: controllare wrangler.jsonc"); return true; }
  return (await l.limit({ key })).success;
}
export const TOO_MANY = "Troppe richieste in poco tempo: aspetta un minuto e riprova.";

// ---------- Richieste ----------
// Indirizzo del sito per il ritorno dalla banca. Su Cloudflare l'indirizzo della richiesta è sempre
// uno di quelli assegnati al sito (Cloudflare non instrada altri nomi), quindi è affidabile.
// SITE_URL, se impostata, ha la precedenza (es. dominio proprio).
export function siteUrl(req) {
  const fixed = String(ENV.SITE_URL || "").replace(/\/$/, "");
  if (/^https:\/\/[a-z0-9.-]+$/i.test(fixed)) return fixed;
  let own = "";
  try { own = new URL(req.url).origin; } catch { return null; }
  if (/^https:\/\/[a-z0-9.-]+$/i.test(own)) return own;
  if (/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(own)) return own; // solo per le prove in locale
  return null;
}

// Accetta solo richieste partite dalle pagine del sito stesso (non da altri siti).
// Sec-Fetch-Site lo scrive il browser e nessuna pagina può falsificarlo: se c'è, decide lui.
// Se manca (browser vecchi), l'origine deve essere l'indirizzo chiamato o quello del sito.
export function fromOwnSite(req) {
  const site = req.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = req.headers.get("origin");
  if (!origin) return true;   // nessuna indicazione: valgono comunque gli altri controlli e il limite di richieste
  let own = null;
  try { own = new URL(req.url).origin; } catch { /* indirizzo non leggibile */ }
  let fixed = null;
  try { fixed = ENV.SITE_URL ? new URL(ENV.SITE_URL).origin : null; } catch { /* non valida */ }
  return origin === own || (fixed && origin === fixed);
}

// Controlli uguali per tutte le richieste POST: metodo, provenienza, formato, dimensione.
// Restituisce { body } oppure { fail: risposta già pronta }.
export async function readBody(req, max) {
  const fail = (error, status) => ({ fail: json({ error }, status) });
  if (req.method !== "POST") return fail("Metodo non consentito.", 405);
  if (!fromOwnSite(req)) return fail("Richiesta non consentita.", 403);
  if (!(req.headers.get("content-type") || "").toLowerCase().startsWith("application/json")) return fail("Formato non valido.", 415);
  if (Number(req.headers.get("content-length") || 0) > max) return fail("Richiesta troppo grande.", 413);
  try {
    const text = await req.text();
    if (text.length > max) return fail("Richiesta troppo grande.", 413);
    const body = JSON.parse(text);
    if (body && typeof body === "object" && !Array.isArray(body)) return { body };
  } catch { /* non è JSON */ }
  return fail("Richiesta non valida.", 400);
}

// ---------- Codici e firme ----------
// Numero casuale sicuro da 0 a n-1 (senza sbilanciamenti)
function randomIndex(n) {
  const limit = Math.floor(256 / n) * n;
  const b = new Uint8Array(1);
  do { crypto.getRandomValues(b); } while (b[0] >= limit);
  return b[0] % n;
}

// Codice ordine generato dal SERVER: data e ora italiane + 6 caratteri casuali (circa un miliardo di combinazioni)
export const ORDER_CODE = /^BL\d{4}-\d{4}-[A-Z2-9]{6}$/;
export function newOrderCode(now = new Date()) {
  const parts = new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(now);
  const get = (t) => parts.find(p => p.type === t).value;
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let rnd = "";
  for (let i = 0; i < 6; i++) rnd += abc[randomIndex(abc.length)];
  return `BL${get("day")}${get("month")}-${get("hour")}${get("minute")}-${rnd}`;
}

// Firma HMAC-SHA256 e confronto in tempo costante
const enc = new TextEncoder();
export async function hmac(key, message) {
  const k = await crypto.subtle.importKey("raw", typeof key === "string" ? enc.encode(key) : key,
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(message)));
}
export const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

// Ricevuta firmata: lega codice ordine e importo. Senza la firma giusta la verifica non risponde.
function signingKey() {
  return ENV.BLEND_SIGNING_KEY || ENV.AXERVE_API_KEY || "";
}
export async function signReceipt(code, cents) {
  return b64url(await hmac(signingKey(), `blend-verifica|${code}|${cents}`));
}
export async function checkReceipt(code, cents, token) {
  if (!signingKey()) return false;
  const expected = enc.encode(await signReceipt(code, cents));
  const given = enc.encode(String(token || "").slice(0, 200));
  return sameBytes(expected, given);
}

// ---------- Testo del cliente ----------
// Niente caratteri di controllo, invisibili o che invertono la lettura; spazi compattati; lunghezza massima
export function plainText(s, max) {
  return String(typeof s === "string" ? s : "")
    .normalize("NFC")
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, " ")
    .replace(/[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .replace(/\p{Cs}/gu, "");      // mezza emoji rimasta dal taglio
}
// Per la banca: il nome arriva anche nel suo pannello, quindi niente caratteri da codice
export const bankText = (s, max) => plainText(String(s ?? "").replace(/[<>"'`&\\]/g, ""), max);

// Controllata solo dopo aver verificato che sia lunga al massimo 50 caratteri
export const EMAIL = /^[a-z0-9._%+-]{1,40}@[a-z0-9-]{1,40}(\.[a-z0-9-]{1,40}){0,3}\.[a-z]{2,10}$/i;
