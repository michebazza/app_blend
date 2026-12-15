// Service worker di BLEND: rete prima, copia salvata solo se manca la connessione.
// Quando si cambiano i file del sito, aumentare il numero di versione.
const CACHE = "blend-pwa-v33";
const MAX_ENTRIES = 80;
const PRECACHE = [
  "./", "index.html", "404.html", "styles.css", "app.js",
  "manifest.json", "logo.png", "icon-192.png", "icon-512.png", "icon-maskable-192.png", "icon-maskable-512.png", "apple-touch-icon.png"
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

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;       // solo file del sito
  if (url.pathname.startsWith("/.netlify/") || url.pathname.startsWith("/api/") || url.pathname.startsWith("/scontrino/")) return; // server e scontrini: mai in memoria
  const keep = !url.search;                                // indirizzi con parametri (es. codici ordine): mai in memoria

  event.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (keep && res.ok && res.type === "basic") {
        const copy = res.clone();
        event.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)).then(trimCache));
      }
      return res;
    } catch (err) {
      const cached = await caches.match(req, { ignoreSearch: true });
      if (cached) return cached;
      if (req.mode === "navigate") {
        const page = await caches.match("index.html");
        if (page) return page;
      }
      throw err;
    }
  })());
});
