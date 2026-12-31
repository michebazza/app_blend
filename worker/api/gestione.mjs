// Gestione del locale: esauriti, servizi fermati e statistiche. Si entra con un PIN che sta solo su Cloudflare
// (Secret BLEND_GESTIONE_PIN). Il PIN viaggia una volta sola: il server lo cambia con un pass firmato, valido un anno
// con "Ricorda questo tablet" oppure mezza giornata. Il pass non contiene il PIN e smette di valere se il PIN cambia.
import { json, readBody, clientKey, underLimit, hmac, sameBytes, b64url, ENV, TOO_MANY } from "../lib/sicurezza.mjs";
import { CATALOG, CATALOG_IDS, SWITCHES } from "../lib/catalogo.mjs";
import { readSoldOut, changeSoldOut, replaceSoldOut } from "../lib/esauriti.mjs";
import { readStats } from "../lib/statistiche.mjs";

// Chiave casuale per confrontare il PIN in tempo costante: creata alla prima richiesta,
// perché Cloudflare non permette valori casuali all'avvio del Worker.
let SALT = null;
const salt = () => (SALT ??= crypto.getRandomValues(new Uint8Array(32)));
const wait = (ms) => new Promise(r => setTimeout(r, ms));

const HOUR_MS = 3600 * 1000;
const TABLET_MS = 365 * 24 * HOUR_MS, SESSION_MS = 12 * HOUR_MS;
const PASS_RE = /^(\d{13})\.([A-Za-z0-9_-]{43})$/;
const TABLET_KEY = "chiave-tablet";
let tabletKeyCache = null;

// Chiave segreta per firmare i pass: BLEND_SIGNING_KEY se c'è, altrimenti una chiave casuale
// creata una volta e tenuta nell'archivio KV (mai mandata a nessuno).
async function tabletKey() {
  const fixed = String(ENV.BLEND_SIGNING_KEY || "");
  if (fixed.length >= 32) return fixed;
  if (tabletKeyCache) return tabletKeyCache;
  if (!ENV.KV) throw new Error("archivio BLEND_KV non collegato");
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

async function makePass(ms) {
  const exp = Date.now() + ms;
  return { pass: `${exp}.${await passSig(exp)}`, until: exp };
}

async function passOk(given) {
  if (typeof given !== "string" || given.length > 80) return false;
  const m = PASS_RE.exec(given);
  if (!m) return false;
  const exp = Number(m[1]), now = Date.now();
  if (!(exp > now && exp <= now + TABLET_MS + 24 * HOUR_MS)) return false;
  const enc = new TextEncoder();
  return sameBytes(enc.encode(await passSig(exp)), enc.encode(m[2]));
}

async function pinOk(given) {
  const real = ENV.BLEND_GESTIONE_PIN || "";
  if (typeof given !== "string" || given.length > 64) return false;
  return sameBytes(await hmac(salt(), given), await hmac(salt(), real));
}

const validIds = (a) => Array.isArray(a) && a.length <= 500 && a.every(x => typeof x === "string" && CATALOG_IDS.has(x)) && new Set(a).size === a.length;

export default async function gestione(req) {
  const { body, fail } = await readBody(req, 16000);
  if (fail) return fail;
  if ((ENV.BLEND_GESTIONE_PIN || "").length < 6) return json({ error: "La gestione non è attiva: manca il PIN nelle impostazioni di Cloudflare." }, 503);

  // Chi prova un PIN: pochi tentativi al minuto per collegamento, più un freno generale contro chi usa tanti indirizzi.
  // Un tablet già riconosciuto lavora con un limite largo, così si possono segnare molti prodotti di fila.
  const viaPass = body.pass !== undefined, who = clientKey(req);
  const allowed = viaPass ? await underLimit("RL_TABLET", who) : (await underLimit("RL_GESTIONE", who)) && (await underLimit("RL_PIN", "tutti"));
  if (!allowed) return json({ error: TOO_MANY }, 429);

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
    if (body.on !== undefined || body.off !== undefined) {      // solo le voci toccate: on = esaurite, off = di nuovo disponibili
      const on = body.on || [], off = body.off || [];
      if (!validIds(on) || !validIds(off) || on.some(id => off.includes(id))) return json({ error: "Elenco non valido: ricarica la pagina." }, 400);
      return json({ ids: await changeSoldOut(on, off), salvato: true });
    }
    if (body.ids !== undefined) {                     // pagine fino alla 1.17: elenco intero
      if (!validIds(body.ids)) return json({ error: "Elenco non valido: ricarica la pagina." }, 400);
      return json({ ids: await replaceSoldOut(body.ids) });
    }
    const ids = await readSoldOut();
    if (body.solo === "esauriti") return json({ ids });          // la pagina è aperta da un po': solo l'elenco aggiornato
    const out = { ids, catalog: CATALOG, switches: SWITCHES };
    if (!viaPass && body.ricorda !== undefined) {
      const ricorda = body.ricorda === true;
      if (ricorda || body.v) Object.assign(out, await makePass(ricorda ? TABLET_MS : SESSION_MS), { ricorda });   // le pagine fino alla 1.17 salverebbero anche il pass breve
    }
    return json(out);
  } catch (e) {
    console.error("gestione:", e && e.message);
    return json({ error: "Salvataggio non riuscito, riprova tra poco." }, 502);
  }
}
