// Server del sito BLEND su Cloudflare Workers.
// Cloudflare manda qui solo gli indirizzi /api/… e /scontrino/… (vedi wrangler.jsonc): tutte le
// pagine e i file del sito escono direttamente dalla cartella public/.
import { json, useEnv } from "./lib/sicurezza.mjs";
import creaPagamento from "./api/crea-pagamento.mjs";
import verificaPagamento from "./api/verifica-pagamento.mjs";
import esauriti from "./api/esauriti.mjs";
import gestione from "./api/gestione.mjs";
import { salvaScontrino, stampaScontrino } from "./api/scontrino.mjs";

// Indirizzo → funzione e limitatore di richieste (impostati in wrangler.jsonc, per indirizzo IP)
const ROUTES = {
  "/api/crea-pagamento": [creaPagamento, "RL_CREA"],      // 10 al minuto
  "/api/verifica-pagamento": [verificaPagamento, "RL_VERIFICA"],  // 30 al minuto
  "/api/esauriti": [esauriti, "RL_ESAURITI"],             // 60 al minuto
  "/api/gestione": [gestione, "RL_GESTIONE"],             // 8 al minuto
  "/api/scontrino": [salvaScontrino, "RL_SCONTRINO"]      // 10 al minuto
};
const PRINT_ROUTE = [stampaScontrino, "RL_STAMPA"];
const OLD_HOST = "app-blend.michebazza.workers.dev";
const MAIN_ORIGIN = "https://blend.nologohub.com";        // /scontrino/<codice>: 30 al minuto

export default {
  async fetch(request, env) {
    useEnv(env);
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "");
    // Vecchio indirizzo: i link agli scontrini portano al nuovo indirizzo ufficiale (stessa pagina)
    if (url.hostname === OLD_HOST && path.startsWith("/scontrino/") && (request.method === "GET" || request.method === "HEAD")) {
      return new Response(null, { status: 301, headers: { "Location": MAIN_ORIGIN + url.pathname, "Cache-Control": "no-store" } });
    }
    const route = Object.prototype.hasOwnProperty.call(ROUTES, path) ? ROUTES[path]
      : path.startsWith("/scontrino/") ? PRINT_ROUTE : null;
    if (!route) return json({ error: "Non trovato." }, 404);
    const [handler, limiterName] = route;

    const limiter = env[limiterName];
    if (limiter && typeof limiter.limit === "function") {
      const ip = request.headers.get("cf-connecting-ip") || "sconosciuto";
      const { success } = await limiter.limit({ key: ip });
      if (!success) return json({ error: "Troppe richieste in poco tempo: aspetta un minuto e riprova." }, 429);
    } else {
      console.warn("Limitatore " + limiterName + " non collegato: controllare wrangler.jsonc");
    }

    try {
      return await handler(request);
    } catch (e) {
      console.error(path, e && e.message);
      return json({ error: "Errore del server, riprova tra poco." }, 500);
    }
  }
};
