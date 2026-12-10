// Gestione del locale: segnare i prodotti esauriti. Protetta da un PIN che sta solo su Cloudflare (Secret)
// (variabile BLEND_GESTIONE_PIN), con limite di tentativi e controllo dell'origine.
import { json, fromOwnSite, hmac, sameBytes, ENV } from "../lib/sicurezza.mjs";
import { CATALOG, CATALOG_IDS } from "../lib/catalogo.mjs";
import { readSoldOut, writeSoldOut } from "../lib/esauriti.mjs";

// Chiave casuale per confrontare il PIN in tempo costante: creata alla prima richiesta,
// perché Cloudflare non permette valori casuali all'avvio del Worker.
let SALT = null;
const salt = () => (SALT ??= crypto.getRandomValues(new Uint8Array(32)));
const wait = (ms) => new Promise(r => setTimeout(r, ms));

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

  if (!(await pinOk(body.pin))) {
    console.warn("gestione: PIN errato");
    await wait(600);                                  // rallenta chi prova i PIN a caso
    return json({ error: "PIN non corretto." }, 401);
  }

  try {
    if (body.ids === undefined) {                     // accesso: elenco e stato attuale
      return json({ ids: await readSoldOut(), catalog: CATALOG });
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
