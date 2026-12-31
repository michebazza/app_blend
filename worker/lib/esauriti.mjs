// Prodotti esauriti e servizi fermati dal locale.
// Nell'archivio D1 (BLEND_DB) ogni voce è una riga: due telefoni possono segnare cose diverse nello stesso momento
// senza cancellarsi a vicenda, e il sito vede la modifica subito. In KV resta una copia, che si legge solo se D1 non
// risponde. Senza D1 collegato si usa solo KV: funziona lo stesso, ma una modifica può metterci fino a un minuto.
import { ENV } from "./sicurezza.mjs";
import { CATALOG_IDS } from "./catalogo.mjs";

const KEY = "esauriti";
const known = (ids) => [...new Set(ids)].filter(id => typeof id === "string" && CATALOG_IDS.has(id));
const idsOf = (res) => ((res && res.results) || []).map(r => r.id);
const TABLE = "CREATE TABLE IF NOT EXISTS esauriti (id TEXT PRIMARY KEY)";
const ALL = "SELECT id FROM esauriti";
// Una sola istruzione per qualunque numero di voci (il piano gratuito ha un tetto di istruzioni per richiesta)
const ADD = "INSERT OR IGNORE INTO esauriti (id) SELECT value FROM json_each(?)";
const REMOVE = "DELETE FROM esauriti WHERE id IN (SELECT value FROM json_each(?))";

// Un archivio lento non deve far aspettare il cliente né lo scontrino: dopo due secondi si passa alla copia
function within(ms, work) {
  let timer;
  const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error("risposta troppo lenta")), ms); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

async function fromKV() {
  if (!ENV.KV) throw new Error("archivio BLEND_KV non collegato");
  const d = await ENV.KV.get(KEY, { type: "json", cacheTtl: 30 });
  return known(d && Array.isArray(d.ids) ? d.ids : []);
}
const toKV = (ids) => ENV.KV.put(KEY, JSON.stringify({ ids, updatedAt: new Date().toISOString() }));

async function fromD1() {
  try {
    return known(idsOf(await ENV.DB.prepare(ALL).all()));
  } catch (e) {
    if (!/no such table/i.test(String(e && e.message))) throw e;
    // Prima volta: si crea la tabella portandoci dentro l'elenco che stava in KV (se non si legge, si riprova dopo)
    const old = ENV.KV ? await fromKV() : [];
    await ENV.DB.batch([ENV.DB.prepare(TABLE), ENV.DB.prepare(ADD).bind(JSON.stringify(old))]);
    return old;
  }
}

export async function readSoldOut() {
  if (!ENV.DB) return fromKV();
  try { return await within(2000, fromD1()); }
  catch (e) { console.error("esauriti, D1:", e && e.message); return fromKV(); }
}

// Segna (on) e rimette disponibili (off) solo le voci toccate. Restituisce l'elenco aggiornato.
export async function changeSoldOut(on, off) {
  if (!ENV.DB) {
    const now = new Set(await fromKV());
    on.forEach(id => now.add(id));
    off.forEach(id => now.delete(id));
    await toKV([...now]);
    return [...now];
  }
  await fromD1();                                   // se manca, crea la tabella
  const res = await ENV.DB.batch([
    ENV.DB.prepare(REMOVE).bind(JSON.stringify(off)), ENV.DB.prepare(ADD).bind(JSON.stringify(on)), ENV.DB.prepare(ALL)
  ]);
  const ids = known(idsOf(res[2]));
  if (ENV.KV) await toKV(ids).catch(e => console.error("esauriti, copia in KV:", e && e.message));
  return ids;
}

// Le pagine Gestione fino alla 1.17 mandano l'elenco intero
export async function replaceSoldOut(ids) {
  const keep = new Set(ids);
  return changeSoldOut(ids, (await readSoldOut()).filter(id => !keep.has(id)));
}
