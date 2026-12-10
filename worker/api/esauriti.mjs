// Elenco pubblico dei prodotti esauriti: la pagina lo legge all'apertura
import { json } from "../lib/sicurezza.mjs";
import { readSoldOut } from "../lib/esauriti.mjs";

export default async function esauriti(req) {
  if (req.method !== "GET") return json({ error: "Metodo non consentito." }, 405);
  try {
    return json({ ids: await readSoldOut() });
  } catch (e) {
    console.error("esauriti:", e && e.message);
    return json({ ids: [] });          // in caso di problemi il menu resta tutto disponibile
  }
}
