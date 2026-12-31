// Service worker di BLEND: apre subito dalla copia salvata sul telefono.
// Pagina, codice e stile di una versione si salvano TUTTI INSIEME o per niente: la copia è sempre di una sola versione.
// Una versione nuova si scarica in sottofondo e si vede alla riapertura. {V} lo riempie strumenti/pubblica.mjs.
const VERSION = "{V}";
const CACHE = "blend-" + VERSION;
const MAX_ENTRIES = 80;
const PAGE = "./";
const ESSENTIAL = [`app-${VERSION}.js`, `styles-${VERSION}.css`];
const EXTRA = ["404.html", "manifest.json", "logo-tile.webp"];
const VERSIONED = /^\/(?:(?:app|styles|gestione)-[\d.]+\.(?:js|css)|lingue\/[a-z]{2}-[\d.]+\.json)$/;

let installedAt = 0;
// I file con il numero di versione non cambiano mai: va bene la copia che il browser ha appena scaricato per la pagina,
// così alla prima visita non si scarica tutto due volte. Gli altri si richiedono al sito ("no-cache"), che se non sono
// cambiati risponde solo "è ancora buono".
async function download(url) {
  const versioned = VERSIONED.test(new URL(url, self.location.href).pathname);
  const res = await fetch(new Request(url, { cache: versioned ? "default" : "no-cache" }));
  if (!res.ok) throw new Error(url + " " + res.status);
  return clean(res);
}
// Lingue già usate su questo telefono: la versione nuova si porta dietro i loro testi, così si apre subito anche in quella lingua
async function languages() {
  const found = new Set();
  for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) {
    const m = /\/lingue\/([a-z]{2})(?:-[\d.]+)?\.json$/.exec(new URL(r.url).pathname);
    if (m) found.add(`lingue/${m[1]}-${VERSION}.json`);
  }
  return [...found];
}
self.addEventListener("install", (event) => {
  installedAt = Date.now();
  event.waitUntil((async () => {
    const page = await download(PAGE);
    if (!(await page.clone().text()).includes(`data-v="${VERSION}"`)) throw new Error("pagina di un'altra versione: si riprova alla prossima apertura");
    const urls = ESSENTIAL.concat(await languages().catch(() => []));
    const files = await Promise.all(urls.map(download));
    const cache = await caches.open(CACHE);
    await Promise.all(urls.map((u, i) => cache.put(u, files[i])));
    await Promise.all(EXTRA.map((u) => download(u).then((r) => cache.put(u, r)).catch(() => null)));
    await cache.put(PAGE, page);                  // per ultima: se c'è la pagina, c'è anche tutto il resto
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter((k) => k !== CACHE);
    await Promise.all(old.map((k) => caches.delete(k)));
    await self.clients.claim();
    // Solo per chi arriva dalle versioni fino alla 1.16.1, che potevano salvare file mescolati: se ha appena aperto il
    // sito, riparte subito da quello nuovo. Chi sta già ordinando non viene interrotto.
    if (old.some((k) => k.startsWith("blend-pwa-")) && installedAt && Date.now() - installedAt < 10000) {
      const open = await self.clients.matchAll({ type: "window" });
      // Mai "await" su navigate qui: la pagina aspetterebbe la fine di questa attivazione, e viceversa
      open.filter((c) => !c.url.includes("/scontrino/")).forEach((c) => { c.navigate(c.url).catch(() => null); });
    }
  })());
});

async function trimCache(cache) {
  const keys = await cache.keys();
  const extra = keys.filter((r) => { const p = new URL(r.url).pathname; return p !== "/" && !ESSENTIAL.includes(p.slice(1)); });
  for (let i = 0; i < extra.length - MAX_ENTRIES; i++) await cache.delete(extra[i]);
}

// Copia pulita di una risposta che era passata da un reindirizzamento (le pagine non possono usarla così com'è)
async function clean(res) {
  if (!res || !res.redirected) return res;
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;         // solo file del sito
  const p = url.pathname;
  if (p.startsWith("/api/") || p.startsWith("/scontrino/") || p === "/sw.js") return;   // server, scontrini e questo file: mai in memoria
  if (url.search) return;                                  // indirizzi con parametri (es. codici ordine): sempre dalla rete
  const home = req.mode === "navigate" && (p === "/" || p === "/index.html");
  const versioned = VERSIONED.test(p);

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(home ? PAGE : req);
    // Pagina del sito e file con il numero di versione: la copia salvata è già quella giusta, non cambia mai
    if (cached && (home || versioned)) return cached;
    const network = fetch(req, versioned || home ? undefined : { cache: "no-cache" }).then((res) => {
      if (!home && res.ok && res.type === "basic") {       // la pagina si salva solo insieme al suo codice, in "install"
        const copy = res.clone();
        event.waitUntil(clean(copy).then((c) => cache.put(req, c)).then(() => trimCache(cache)).catch(() => null));
      }
      return res;
    });
    if (cached) {                                          // tutto il resto (immagini, lingue…): copia subito, aggiornamento dopo
      event.waitUntil(network.catch(() => null));
      return cached;
    }
    try {
      return await network;
    } catch (err) {
      const page = req.mode === "navigate" ? await cache.match(PAGE) : null;
      if (page) return page;
      throw err;
    }
  })());
});
