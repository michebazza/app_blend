// Collegamento ad Axerve Ecommerce Solutions (Banca Sella), API REST.
// Le credenziali stanno SOLO nei segreti del sito su Cloudflare:
//   AXERVE_SHOP_LOGIN   lo "shop login" del locale (back office Axerve)
//   AXERVE_API_KEY      la ApiKey generata nel back office (sezione sicurezza)
//   AXERVE_ENV          "test" per le prove, "live" per i pagamenti veri
import { ENV } from "./sicurezza.mjs";

const HOSTS = {
  test: { api: "https://sandbox.gestpay.net", page: "https://sandbox.gestpay.net" },
  live: { api: "https://ecomms2s.sella.it", page: "https://ecomm.sella.it" }
};
const TIMEOUT_MS = 8000; // oltre questo tempo la banca si considera non raggiungibile

export function axerveConfig() {
  const shopLogin = String(ENV.AXERVE_SHOP_LOGIN || "").trim();
  const apiKey = String(ENV.AXERVE_API_KEY || "").trim();
  const env = ENV.AXERVE_ENV === "live" ? "live" : "test";
  const ok = /^[A-Za-z0-9_-]{3,30}$/.test(shopLogin) && apiKey.length >= 10;
  return { ok, shopLogin, apiKey, env, hosts: HOSTS[env] };
}

async function call(cfg, path, body) {
  const res = await fetch(cfg.hosts.api + path, {
    method: "POST",
    headers: { Authorization: "apikey " + cfg.apiKey, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    redirect: "manual",                  // la banca non deve mai mandarci altrove
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  if (res.status >= 300 && res.status < 400) throw new Error(`Axerve ${path}: reindirizzamento inatteso`);
  let data = null;
  try { data = await res.json(); } catch { /* risposta non JSON */ }
  const code = data && data.error && String(data.error.code);
  if (!res.ok || code !== "0") {
    const desc = data && data.error && data.error.description;
    throw new Error(`Axerve ${path}: HTTP ${res.status}, codice ${code}, ${String(desc || "nessuna descrizione").slice(0, 200)}`);
  }
  return data.payload || {};
}

// Crea il pagamento e restituisce l'indirizzo della pagina di pagamento di Banca Sella.
export async function createPayment(cfg, { amount, orderCode, buyerName, buyerEmail, baseUrl, italian = true }) {
  const payload = await call(cfg, "/api/v1/payment/create/", {
    shopLogin: cfg.shopLogin,
    amount: amount.toFixed(2),
    currency: "EUR",
    shopTransactionID: orderCode,
    buyerName,
    buyerEmail,
    languageId: italian ? "1" : "2",     // pagina della banca: italiano, oppure inglese per chi usa il sito in un'altra lingua
    responseURLs: {
      buyerOK: `${baseUrl}/?pagato=${orderCode}`,
      buyerKO: `${baseUrl}/?annullato=${orderCode}`
    }
  });
  const token = String(payload.paymentToken || "");
  if (!/^[A-Za-z0-9._-]{4,200}$/.test(token)) throw new Error("Axerve: paymentToken mancante o non valido");
  const url = `${cfg.hosts.page}/pagam/pagam.aspx?a=${encodeURIComponent(cfg.shopLogin)}&b=${encodeURIComponent(token)}`;
  return { url };
}

// Chiede a Banca Sella com'è andato il pagamento di un ordine.
export async function paymentDetail(cfg, orderCode) {
  const p = await call(cfg, "/api/v1/payment/detail/", { shopLogin: cfg.shopLogin, shopTransactionID: orderCode });
  const result = String(p.transactionResult || "").toUpperCase();
  const amount = Number(String(p.amount || "0").replace(",", "."));
  return {
    paid: result === "OK",
    pending: result === "XX",
    amount: Number.isFinite(amount) ? amount : 0
  };
}
