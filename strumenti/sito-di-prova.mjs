// Il sito sul proprio computer, come su Cloudflare:   node strumenti/sito-di-prova.mjs [cartella] [porta]
// - /api/… e /scontrino/… passano dal server vero (worker/index.mjs) con archivi e banca finti;
// - tutto il resto sono i file di public/ con le intestazioni di _headers, compressi, e 404.html se mancano.
// Indirizzi in più, solo per le prove: /__reset (azzera i limiti), /__lento?ms= (pagina lenta), /__kv, /__blobs?giu=1|0
// (KV guasto), /__d1?giu=1|0 (D1 guasto), /__traffico (file spediti dall'ultima volta), /__banca[?paga=CODICE&importo=] (pagamenti finti), /__attese (finisci i lavori rimasti).
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { brotliCompressSync, constants as Z } from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";
import { fintoCloudflare, fintaBanca } from "./finto-cloudflare.mjs";

const ROOT = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
const PORT = Number(process.argv[3] || 8790);
const PUB = path.join(ROOT, "public");
const worker = (await import(pathToFileURL(path.join(ROOT, "worker/index.mjs")))).default;
const cf = fintoCloudflare(), bank = fintaBanca();
let lento = 0, spediti = [];

// _headers: blocco /* più i blocchi dei singoli indirizzi (anche con * in fondo)
const tutte = {}, blocchi = {};
let cur = null;
for (const line of (await readFile(path.join(PUB, "_headers"), "utf8")).split("\n")) {
  if (/^#/.test(line)) continue;
  if (/^\S/.test(line)) { const k = line.trim(); cur = k === "/*" ? tutte : (blocchi[k] = blocchi[k] || {}); continue; }
  const m = line.match(/^\s+([A-Za-z-]+):\s*(.+)$/);
  if (cur && m) cur[m[1]] = m[2];
}
const intestazioni = (p) => Object.entries(blocchi).filter(([k]) => k === p || (k.endsWith("*") && p.startsWith(k.slice(0, -1)))).reduce((o, [, h]) => Object.assign(o, h), { ...tutte });

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };
const PROVE = {
  "/__reset": () => { cf.azzera(); return "ok"; },
  "/__lento": (q) => { lento = Number(q.get("ms") || 0); return "ok"; },
  "/__blobs": (q) => { cf.stato.kvGiu = q.get("giu") === "1"; return "ok"; },
  "/__d1": (q) => { cf.stato.d1Giu = q.get("giu") === "1"; return "ok"; },
  "/__traffico": () => { const x = spediti; spediti = []; return { kb: Math.round(x.reduce((a, [, n]) => a + n, 0) / 1024), file: x }; },
  "/__kv": () => ({ keys: [...cf.stato.kv.keys()], opts: Object.fromEntries(cf.stato.kvOpts) }),
  "/__attese": async () => { await Promise.all(cf.stato.attese.splice(0)); return "ok"; },
  "/__banca": (q) => { const c = q.get("paga"); if (c) bank.paid[c] = q.get("importo") || bank.created[c]?.amount; return bank; }
};

http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://127.0.0.1:${PORT}`);
  try {
    if (Object.hasOwn(PROVE, u.pathname)) {
      const out = await PROVE[u.pathname](u.searchParams), testo = typeof out === "string";
      res.writeHead(200, { "Content-Type": testo ? "text/plain" : "application/json" }); return res.end(testo ? out : JSON.stringify(out));
    }
    if (u.pathname.startsWith("/api/") || u.pathname.startsWith("/scontrino/")) {
      const chunks = []; for await (const c of req) chunks.push(c);
      const headers = new Headers(req.headers); headers.set("cf-connecting-ip", req.headers["x-prova-ip"] || "127.0.0.1");
      const r = await worker.fetch(new Request(u, { method: req.method, headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks) }), cf.env, cf.ctx);
      res.writeHead(r.status, Object.fromEntries(r.headers)); return res.end(Buffer.from(await r.arrayBuffer()));
    }
    let p = decodeURIComponent(u.pathname); if (p.endsWith("/")) p += "index.html";
    if (lento && p === "/index.html") await new Promise(r => setTimeout(r, lento));
    const file = path.join(PUB, p);
    if (!file.startsWith(PUB + path.sep) || ["/_headers", "/_redirects", "/.assetsignore"].includes(p)) throw new Error("non servito");
    let data = await readFile(file);
    const h = { "Cache-Control": "public, max-age=0, must-revalidate", ...intestazioni(u.pathname), "Content-Type": TYPES[path.extname(file)] || "application/octet-stream",
      ETag: `"${createHash("sha1").update(data).digest("hex")}"` };
    if (req.headers["if-none-match"] === h.ETag) { spediti.push([u.pathname + " (invariato)", 200]); res.writeHead(304, h); return res.end(); }
    if (/\bbr\b/.test(req.headers["accept-encoding"] || "") && /\.(html|js|css|json)$/.test(file)) {
      h["Content-Encoding"] = "br"; data = brotliCompressSync(data, { params: { [Z.BROTLI_PARAM_QUALITY]: 4 } });
    }
    spediti.push([u.pathname, data.length]);
    res.writeHead(200, h); res.end(data);
  } catch (e) {
    res.writeHead(404, { ...tutte, "Content-Type": "text/html; charset=utf-8" });
    res.end(await readFile(path.join(PUB, "404.html")));
  }
}).listen(PORT, "127.0.0.1", () => console.log(`Sito di prova: http://127.0.0.1:${PORT}/  (cartella ${ROOT})`));
