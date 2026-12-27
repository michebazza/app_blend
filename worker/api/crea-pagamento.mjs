// Riceve l'ordine dalla pagina, ricalcola il prezzo dal listino e crea il
// pagamento su Banca Sella (Axerve). Il totale NON viene mai preso dal telefono,
// e il codice ordine lo genera il server.
import { priceOrder } from "../lib/prezzi.mjs";
import { cartIds, CATALOG_IDS } from "../lib/catalogo.mjs";
import { readSoldOut } from "../lib/esauriti.mjs";
import { axerveConfig, createPayment } from "../lib/axerve.mjs";
import { json, siteUrl, fromOwnSite, newOrderCode, signReceipt, cleanText, EMAIL } from "../lib/sicurezza.mjs";


const MAX_BODY = 20000;

export default async function creaPagamento(req) {
  if (req.method !== "POST") return json({ error: "Metodo non consentito." }, 405);
  if (!fromOwnSite(req)) return json({ error: "Richiesta non consentita." }, 403);
  if (!(req.headers.get("content-type") || "").toLowerCase().startsWith("application/json")) {
    return json({ error: "Formato non valido." }, 415);
  }
  if (Number(req.headers.get("content-length") || 0) > MAX_BODY) return json({ error: "Richiesta troppo grande." }, 413);

  const cfg = axerveConfig();
  const baseUrl = siteUrl(req);
  if (!cfg.ok || !baseUrl) {
    if (!baseUrl) console.error("Indirizzo del sito non valido (impostare SITE_URL)");
    return json({ error: "Il pagamento online non è ancora attivo: scegli un altro metodo." }, 503);
  }

  let body;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY) throw new Error("troppo grande");
    body = JSON.parse(text);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("forma");
  } catch {
    return json({ error: "Richiesta non valida." }, 400);
  }

  const buyerName = cleanText(body.name, 50);
  const buyerEmail = String(body.email || "").trim();
  if (buyerName.length < 2) return json({ error: "Manca il nome." }, 400);
  if (buyerEmail.length > 50 || !EMAIL.test(buyerEmail)) return json({ error: "Email non valida (massimo 50 caratteri)." }, 400);

  if (body.mode === "piccinino") return json({ error: "Al Piccinino si paga direttamente lì." }, 400);

  let order;
  try {
    order = priceOrder(body);
  } catch (e) {
    return json({ error: e.expose ? e.message : "Ordine non valido." }, 400);
  }

  // Niente pagamenti per prodotti segnati come esauriti dal locale
  let soldOut = [];
  try { soldOut = await readSoldOut(); } catch (e) { console.error("esauriti:", e && e.message); }
  const finished = cartIds(body.cart).find(id => soldOut.includes(id));
  if (finished) return json({ error: `"${CATALOG_IDS.get(finished)}" è esaurito: toglilo dal carrello e riprova.` }, 409);

  const orderCode = newOrderCode();
  const cents = Math.round(order.total * 100);
  try {
    const { url } = await createPayment(cfg, { amount: order.total, orderCode, buyerName, buyerEmail, baseUrl });
    return json({ url, total: order.total, orderCode, receipt: await signReceipt(orderCode, cents), test: cfg.env === "test" });
  } catch (e) {
    console.error(e.message);
    return json({ error: "Il servizio di pagamento di Banca Sella non ha risposto: riprova o scegli un altro metodo." }, 502);
  }
}
