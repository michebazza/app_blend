// Quando il cliente torna dalla pagina di Banca Sella, la pagina chiede qui
// se il pagamento di quell'ordine è andato davvero a buon fine.
// Risponde solo a chi ha la ricevuta firmata dal server per quel codice e quell'importo,
// e conferma il pagamento solo se l'importo incassato dalla banca è esattamente quello.
import { axerveConfig, paymentDetail } from "../lib/axerve.mjs";
import { json, fromOwnSite, ORDER_CODE, checkReceipt } from "../lib/sicurezza.mjs";


export default async function verificaPagamento(req) {
  if (req.method !== "GET") return json({ error: "Metodo non consentito." }, 405);
  if (!fromOwnSite(req)) return json({ error: "Richiesta non consentita." }, 403);
  const cfg = axerveConfig();
  if (!cfg.ok) return json({ error: "Pagamento online non attivo." }, 503);

  const q = new URL(req.url).searchParams;
  const code = q.get("ordine") || "";
  const centsText = q.get("importo") || "";
  const receipt = q.get("r") || "";
  if (!ORDER_CODE.test(code) || !/^\d{1,6}$/.test(centsText)) return json({ error: "Richiesta non valida." }, 400);
  const cents = Number(centsText);
  if (!(await checkReceipt(code, cents, receipt))) return json({ error: "Richiesta non valida." }, 403);

  try {
    const d = await paymentDetail(cfg, code);
    const paidCents = Math.round(d.amount * 100);
    return json({
      paid: d.paid && paidCents === cents,
      pending: d.pending,
      amount: d.amount,
      test: cfg.env === "test"
    });
  } catch (e) {
    console.error(e.message);
    return json({ error: "Verifica non riuscita, riprova tra poco." }, 502);
  }
}
