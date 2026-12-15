// Service worker di BLEND: apre subito dalla copia salvata e aggiorna in sottofondo (rete se manca la copia).
// Quando si cambiano i file del sito, aumentare il numero di versione.
const CACHE = "blend-pwa-v40";
const MAX_ENTRIES = 80;
const PRECACHE = [
  "./", "index.html", "404.html", "styles.css", "app.js",
  "manifest.json", "logo-tile.png", "icon-192.png", "icon-512.png", "apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  // Ogni file è aggiunto da solo: se uno manca, gli altri vengono salvati lo stesso
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.all(PRECACHE.map((url) => cache.add(url).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function trimCache() {
  const cache = await caches.open(CACHE);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_ENTRIES; i++) await cache.delete(keys[i]);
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
  if (url.origin !== self.location.origin) return;       // solo file del sito
  if (url.pathname.startsWith("/.netlify/") || url.pathname.startsWith("/api/") || url.pathname.startsWith("/scontrino/")) return; // server e scontrini: mai in memoria
  const keep = !url.search;                                // indirizzi con parametri (es. codici ordine): mai in memoria

  // Apertura immediata: pagina, stile, codice e logo escono subito dalla copia salvata sul telefono,
  // così la pagina di caricamento compare appena si tocca l'icona. Intanto si scarica la versione nuova,
  // che si vedrà alla prossima apertura. Senza copia salvata (prima visita) si usa la rete.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // "no-cache": la copia nuova si chiede sempre al sito, non alla memoria del browser
    const network = fetch(req, { cache: "no-cache" }).then((res) => {
      if (keep && res.ok && res.type === "basic") {
        const copy = res.clone();
        event.waitUntil(cache.put(req, copy).then(trimCache).catch(() => null));
      }
      return res;
    });
    if (keep) {
      let cached = await cache.match(req);
      if (!cached && req.mode === "navigate" && (url.pathname === "/" || url.pathname === "/index.html")) {
        cached = (await cache.match("./")) || (await cache.match("index.html"));
      }
      if (cached) {
        event.waitUntil(network.catch(() => null));        // aggiornamento in sottofondo
        return clean(cached);
      }
    }
    try {
      return await network;
    } catch (err) {
      const cached = await caches.match(req, { ignoreSearch: true });
      if (cached) return clean(cached);
      if (req.mode === "navigate") {
        const page = await caches.match("index.html");
        if (page) return clean(page);
      }
      throw err;
    }
  })());
});
