// Prodotti esauriti, salvati nell'archivio KV di Cloudflare (collegamento BLEND_KV).
// Nota: una modifica può impiegare fino a circa un minuto per arrivare in tutto il mondo.
import { ENV } from "./sicurezza.mjs";
import { CATALOG_IDS } from "./catalogo.mjs";

const KEY = "esauriti";

function store() {
  if (!ENV.KV || typeof ENV.KV.get !== "function") throw new Error("archivio BLEND_KV non collegato");
  return ENV.KV;
}

export async function readSoldOut() {
  const d = await store().get(KEY, "json");
  const ids = d && Array.isArray(d.ids) ? d.ids : [];
  return ids.filter(id => typeof id === "string" && CATALOG_IDS.has(id));
}

export async function writeSoldOut(ids) {
  await store().put(KEY, JSON.stringify({ ids, updatedAt: new Date().toISOString() }));
}
