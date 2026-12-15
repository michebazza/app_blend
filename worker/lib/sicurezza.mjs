// Strumenti di sicurezza condivisi dal server (Cloudflare Workers).
// Usa solo funzioni standard del web (Web Crypto): niente moduli di Node.

// Impostazioni del sito: arrivano dalle variabili e dai segreti di Cloudflare a ogni richiesta
export const ENV = {};
const ENV_KEYS = ["AXERVE_SHOP_LOGIN", "AXERVE_API_KEY", "AXERVE_ENV", "BLEND_SIGNING_KEY", "BLEND_GESTIONE_PIN", "SITE_URL"];
export function useEnv(env) {
  for (const k of ENV_KEYS) ENV[k] = typeof env[k] === "string" ? env[k] : "";
  ENV.KV = env.BLEND_KV || null;
  ENV.DB = env.BLEND_DB || null;           // statistiche anonime (facoltativo)
}

// Intestazioni su ogni risposta del server
const HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "same-origin"
};
export const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: HEADERS });

// Proprietà "vera" di un oggetto: esclude i nomi nascosti come constructor, toString, __proto__
export const has = (obj, key) => typeof key === "string" && Object.prototype.hasOwnProperty.call(obj, key);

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

// Testo del cliente: niente caratteri di controllo, invisibili o che invertono la lettura
export function cleanText(s, max) {
  return String(s || "")
    .normalize("NFC")
    .replace(/[\u0000-\u001F\u007F-\u009F­​-‏‪-‮⁠-⁩﻿]/g, "")
    .replace(/[<>"'`&\\]/g, "")   // il nome arriva anche nel pannello della banca: niente caratteri da codice
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

// Controllata solo dopo aver verificato che sia lunga al massimo 50 caratteri
export const EMAIL = /^[a-z0-9._%+-]{1,40}@[a-z0-9-]{1,40}(\.[a-z0-9-]{1,40}){0,3}\.[a-z]{2,10}$/i;
