// Archivi e servizi finti per le prove: KV, D1 (SQLite in memoria), limitatori di richieste e Banca Sella.
import { DatabaseSync } from "node:sqlite";

export const PIN = "24681357";       // PIN delle prove: quello vero sta solo su Cloudflare

export function fintoCloudflare({ d1 = true } = {}) {
  const stato = { kv: new Map(), kvOpts: new Map(), kvGiu: false, d1Giu: false, d1Lento: 0, colpi: {}, attese: [] };

  const BLEND_KV = {
    async get(k, o) {
      if (stato.kvGiu) throw new Error("kv giù");
      const type = typeof o === "string" ? o : o && o.type;
      if (o && o.cacheTtl !== undefined && o.cacheTtl < 30) throw new Error("cacheTtl minimo 30");
      const v = stato.kv.get(k);
      return v === undefined ? null : (type === "json" ? JSON.parse(v) : v);
    },
    async put(k, v, o) { if (stato.kvGiu) throw new Error("kv giù"); stato.kv.set(k, String(v)); if (o) stato.kvOpts.set(k, o); }
  };

  const sq = new DatabaseSync(":memory:");
  const su = async () => { if (stato.d1Giu) throw new Error("D1_ERROR: archivio non raggiungibile"); if (stato.d1Lento) await new Promise(r => setTimeout(r, stato.d1Lento)); };
  const errore = (e) => new Error("D1_ERROR: " + e.message);
  const stmt = (sql, args = []) => ({
    sql, bind: (...a) => stmt(sql, a),
    async run() { await su(); try { sq.prepare(sql).run(...args); return { success: true, results: [] }; } catch (e) { throw errore(e); } },
    async all() { await su(); try { return { success: true, results: sq.prepare(sql).all(...args).map(r => ({ ...r })) }; } catch (e) { throw errore(e); } }
  });
  const BLEND_DB = {
    prepare: (sql) => stmt(sql),
    async batch(list) {                                     // tutto o niente, come D1; tetto del piano gratuito
      if (list.length > 50) throw new Error("D1_ERROR: troppe istruzioni in una richiesta");
      await su(); const lento = stato.d1Lento; stato.d1Lento = 0; sq.exec("BEGIN");
      try { const out = []; for (const s of list) out.push(/^\s*SELECT/i.test(s.sql) ? await s.all() : await s.run()); sq.exec("COMMIT"); return out; }
      catch (e) { sq.exec("ROLLBACK"); throw e; }
      finally { stato.d1Lento = lento; }
    }
  };

  const limite = (nome, limit) => ({ async limit({ key }) {
    const ora = Date.now(), k = nome + "|" + key;
    stato.colpi[k] = (stato.colpi[k] || []).filter(t => ora - t < 60000); stato.colpi[k].push(ora);
    return { success: stato.colpi[k].length <= limit };
  } });

  const env = {
    BLEND_KV, ...(d1 ? { BLEND_DB } : {}),
    RL_CREA: limite("crea", 10), RL_VERIFICA: limite("verifica", 30), RL_ESAURITI: limite("esauriti", 60), RL_GESTIONE: limite("gestione", 8),
    RL_SCONTRINO: limite("scontrino", 10), RL_STAMPA: limite("stampa", 30), RL_TABLET: limite("tablet", 60), RL_PIN: limite("pin", 60),
    AXERVE_SHOP_LOGIN: "GESPAY12345", AXERVE_API_KEY: "chiave-di-prova-lunga", AXERVE_ENV: "test", BLEND_GESTIONE_PIN: PIN
  };
  return { env, stato, sq, ctx: { waitUntil: (p) => { stato.attese.push(p); } }, azzera: () => { for (const k in stato.colpi) delete stato.colpi[k]; } };
}

// Banca Sella finta: sostituisce fetch solo per l'indirizzo di prova della banca
export function fintaBanca() {
  const bank = { created: {}, paid: {}, last: null, calls: 0 };
  const vero = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    url = String(url);
    if (!url.startsWith("https://sandbox.gestpay.net")) return vero(url, opts);
    bank.calls++;
    if (opts.headers?.Authorization !== "apikey chiave-di-prova-lunga") return new Response(JSON.stringify({ error: { code: "1", description: "bad key" } }), { status: 401 });
    const body = JSON.parse(opts.body || "{}");
    if (url.endsWith("/api/v1/payment/create/")) {
      if (bank.created[body.shopTransactionID]) return new Response(JSON.stringify({ error: { code: "9", description: "duplicate" } }));
      bank.created[body.shopTransactionID] = body; bank.last = body;
      return new Response(JSON.stringify({ error: { code: "0", description: "ok" }, payload: { paymentToken: "TOK" + body.shopTransactionID.replace(/-/g, ""), paymentID: "000001" } }));
    }
    if (url.endsWith("/api/v1/payment/detail/")) {
      const c = bank.created[body.shopTransactionID], pagato = bank.paid[body.shopTransactionID];
      return new Response(JSON.stringify({ error: { code: "0", description: "ok" }, payload: { transactionResult: pagato ? "OK" : "KO", amount: pagato || (c ? c.amount : "0") } }));
    }
    return new Response("{}", { status: 404 });
  };
  return bank;
}
