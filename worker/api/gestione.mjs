// Gestione del locale: segnare i prodotti esauriti. Protetta da un PIN che sta solo su Cloudflare (Secret)
// (variabile BLEND_GESTIONE_PIN), con limite di tentativi e controllo dell'origine.
// "Ricorda questo tablet": dopo il PIN giusto il server può dare un pass firmato valido un anno.
// Il pass non contiene il PIN; smette di valere se il PIN cambia o alla scadenza.
import { json, fromOwnSite, hmac, sameBytes, b64url, ENV } from "../lib/sicurezza.mjs";
import { CATALOG, CATALOG_IDS, SWITCHES } from "../lib/catalogo.mjs";
import { readSoldOut, writeSoldOut } from "../lib/esauriti.mjs";
import { readStats } from "../lib/statistiche.mjs";

// Chiave casuale per confrontare il PIN in tempo costante: creata alla prima richiesta,
// perché Cloudflare non permette valori casuali all'avvio del Worker.
let SALT = null;
const salt = () => (SALT ??= crypto.getRandomValues(new Uint8Array(32)));
const wait = (ms) => new Promise(r => setTimeout(r, ms));

const PASS_DAYS = 365;
const DAY_MS = 24 * 3600 * 1000;
const PASS_RE = /^(\d{13})\.([A-Za-z0-9_-]{43})$/;
const TABLET_KEY = "chiave-tablet";
let tabletKeyCache = null;

// Chiave segreta per firmare i pass: BLEND_SIGNING_KEY se c'è, altrimenti una chiave casuale
// creata una volta e tenuta nell'archivio KV (mai mandata a nessuno).
async function tabletKey() {
  const fixed = String(ENV.BLEND_SIGNING_KEY || "");
  if (fixed.length >= 32) return fixed;
  if (tabletKeyCache) return tabletKeyCache;
  if (!ENV.KV || typeof ENV.KV.get !== "function") throw new Error("archivio BLEND_KV non collegato");
  let k = await ENV.KV.get(TABLET_KEY);
  if (!k || k.length < 64) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    k = [...bytes].map(b => b.toString(16).padStart(2, "0")).join("");
    await ENV.KV.put(TABLET_KEY, k);
  }
  return (tabletKeyCache = k);
}

async function passSig(exp) {
  return b64url(await hmac(await tabletKey(), `blend-tablet|${exp}|${ENV.BLEND_GESTIONE_PIN || ""}`));
}

async function makePass() {
  const exp = Date.now() + PASS_DAYS * DAY_MS;
  return { pass: `${exp}.${await passSig(exp)}`, until: exp };
}

async function passOk(given) {
  if (typeof given !== "string" || given.length > 80) return false;
  const m = PASS_RE.exec(given);
  if (!m) return false;
  const exp = Number(m[1]), now = Date.now();
  if (!(exp > now && exp <= now + (PASS_DAYS + 1) * DAY_MS)) return false;
  const enc = new TextEncoder();
  return sameBytes(enc.encode(await passSig(exp)), enc.encode(m[2]));
}

async function pinOk(given) {
  const real = ENV.BLEND_GESTIONE_PIN || "";
  if (typeof given !== "string" || given.length > 64) return false;
  return sameBytes(await hmac(salt(), given), await hmac(salt(), real));
}

export default async function gestione(req) {
  if (req.method !== "POST") return json({ error: "Metodo non consentito." }, 405);
  if (!fromOwnSite(req)) return json({ error: "Richiesta non consentita." }, 403);
  if (!(req.headers.get("content-type") || "").toLowerCase().startsWith("application/json")) return json({ error: "Formato non valido." }, 415);
  if (Number(req.headers.get("content-length") || 0) > 16000) return json({ error: "Richiesta troppo grande." }, 413);
  const real = ENV.BLEND_GESTIONE_PIN || "";
  if (real.length < 6) return json({ error: "La gestione non è attiva: manca il PIN nelle impostazioni di Cloudflare." }, 503);

  let body;
  try {
    const text = await req.text();
    if (text.length > 16000) return json({ error: "Richiesta troppo grande." }, 413);
    body = JSON.parse(text);
  } catch { return json({ error: "Richiesta non valida." }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Richiesta non valida." }, 400);

  const viaPass = body.pass !== undefined;
  let ok = false;
  try {
    ok = viaPass ? await passOk(body.pass) : await pinOk(body.pin);
  } catch (e) {
    console.error("gestione:", e && e.message);
    return json({ error: "Accesso non riuscito, riprova tra poco." }, 502);
  }
  if (!ok) {
    console.warn(viaPass ? "gestione: pass del tablet non valido o scaduto" : "gestione: PIN errato");
    await wait(600);                                  // rallenta chi prova i PIN a caso
    return json(viaPass
      ? { error: "Accesso scaduto o PIN cambiato: inserisci di nuovo il PIN.", pass: "scaduto" }
      : { error: "PIN non corretto." }, 401);
  }

  if (body.stats !== undefined) {                     // statistiche anonime degli ultimi N giorni
    try { return json(await readStats(Number(body.stats))); }
    catch (e) { console.error("statistiche:", e && e.message); return json({ error: "Statistiche non disponibili, riprova tra poco." }, 502); }
  }
  try {
    if (body.ids === undefined) {                     // accesso: elenco e stato attuale
      const out = { ids: await readSoldOut(), catalog: CATALOG, switches: SWITCHES };
      if (!viaPass && body.ricorda === true) Object.assign(out, await makePass());
      return json(out);
    }
    const ids = body.ids;
    if (!Array.isArray(ids) || ids.length > 500 || !ids.every(x => typeof x === "string" && CATALOG_IDS.has(x)) || new Set(ids).size !== ids.length) {
      return json({ error: "Elenco non valido: ricarica la pagina." }, 400);
    }
    await writeSoldOut(ids);
    return json({ ids });
  } catch (e) {
    console.error("gestione:", e && e.message);
    return json({ error: "Salvataggio non riuscito, riprova tra poco." }, 502);
  }
}
