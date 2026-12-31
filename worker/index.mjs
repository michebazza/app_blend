// Server del sito BLEND su Cloudflare Workers.
// Cloudflare manda qui solo gli indirizzi /api/… e /scontrino/… (vedi wrangler.jsonc): tutte le
// pagine e i file del sito escono direttamente dalla cartella public/.
import { json, notice, useEnv, clientKey, underLimit, TOO_MANY } from "./lib/sicurezza.mjs";
import creaPagamento from "./api/crea-pagamento.mjs";
import verificaPagamento from "./api/verifica-pagamento.mjs";
import esauriti from "./api/esauriti.mjs";
import gestione from "./api/gestione.mjs";
import { salvaScontrino, stampaScontrino } from "./api/scontrino.mjs";

// Indirizzo → funzione e limitatore di richieste per indirizzo IP (i numeri sono in wrangler.jsonc).
// La gestione i suoi limiti li applica da sola: sono diversi per chi prova un PIN e per un tablet già riconosciuto.
const ROUTES = {
  "/api/crea-pagamento": [creaPagamento, "RL_CREA"],
  "/api/verifica-pagamento": [verificaPagamento, "RL_VERIFICA"],
  "/api/esauriti": [esauriti, "RL_ESAURITI"],
  "/api/gestione": [gestione, null],
  "/api/scontrino": [salvaScontrino, "RL_SCONTRINO"]
};
const PRINT = "/scontrino/";                               // /scontrino/<codice>: la pagina che stampa
const OLD_HOST = "app-blend.michebazza.workers.dev";       // vecchio indirizzo: i suoi link portano a quello ufficiale
const MAIN_ORIGIN = "https://blend.nologohub.com";

export default {
  async fetch(request, env, ctx) {
    useEnv(env);
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "");
    const print = (path + "/").startsWith(PRINT);
    if (print && url.hostname === OLD_HOST && (request.method === "GET" || request.method === "HEAD")) {
      return new Response(null, { status: 301, headers: { "Location": MAIN_ORIGIN + url.pathname, "Cache-Control": "no-store" } });
    }
    // Lo scontrino lo apre una persona: anche gli errori devono essere una pagina leggibile, non dati tecnici
    const fail = (title, text, status) => print ? notice(title, [text, "L'ordine completo è comunque nel messaggio WhatsApp."], status) : json({ error: text }, status);
    const [handler, limiter] = print ? [stampaScontrino, "RL_STAMPA"] : Object.hasOwn(ROUTES, path) ? ROUTES[path] : [];
    if (!handler) return json({ error: "Non trovato." }, 404);

    try {
      if (limiter && !(await underLimit(limiter, clientKey(request)))) return fail("Un attimo di pazienza", TOO_MANY, 429);
      // dopo(…): lavoro da finire dopo aver già risposto (es. le statistiche)
      return await handler(request, { dopo: (p) => { if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(p); return p; } });
    } catch (e) {
      console.error(path.replace(/^(\/scontrino\/).*/, "$1…"), e && e.message);
      return fail("Qualcosa non ha funzionato", "Errore del server, riprova tra poco.", 500);
    }
  }
};
