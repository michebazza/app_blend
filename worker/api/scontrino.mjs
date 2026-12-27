// Scontrino da stampare (carta termica 80 mm).
// 1) POST /api/scontrino: al momento dell'invio la pagina manda qui l'ordine. Il server ricalcola
//    prezzi e totale dal listino e conserva lo scontrino per 48 ore sotto un codice segreto.
// 2) GET /scontrino/<codice>: il link in fondo al messaggio WhatsApp apre il PDF pronto da stampare.
// Il codice segreto lo crea il telefono del cliente (20 caratteri casuali): così il link è già nel
// messaggio senza far aspettare il cliente. Un codice già usato non si può sovrascrivere.
import { priceOrder } from "../lib/prezzi.mjs";
import { json, fromOwnSite, has, ENV } from "../lib/sicurezza.mjs";
import { receiptPdf } from "../lib/scontrino-pdf.mjs";
import { recordOrder } from "../lib/statistiche.mjs";

export const TOKEN = /^[a-km-np-z2-9]{20}$/;
const CODE = /^BL\d{4}-\d{4}-[A-Z0-9]{3,6}$/;
const TTL_SECONDS = 48 * 3600;
const MAX_BODY = 60000;
const KEY = (t) => "scontrino:" + t;
const MODES = { asporto: "Lo porto via", tavolo: "Lo mangio qui", domicilio: "A domicilio", piccinino: "Al Piccinino" };
const WITH_TABLE = ["tavolo", "piccinino"];
const POKE_KEYS = [["base", "BASI"], ["veggy", "VEGGY"], ["protein", "PROTEINE"], ["condimento", "CONDIMENTI"], ["salsa", "SALSE"], ["topping", "TOPPING"]];

const round2 = (n) => Math.round(n * 100) / 100;
const eur = (n) => round2(n).toFixed(2).replace(".", ",");

// Testo del cliente: niente caratteri di controllo o invisibili, spazi compattati, lunghezza massima
function plain(s, max) {
  return String(typeof s === "string" ? s : "")
    .normalize("NFC")
    .replace(/[\u0000-\u001F\u007F-\u009F­​-‏‪-‮⁠-⁩﻿]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function nowRome() {
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).format(new Date()).replace(",", "");
}

// Se il listino non torna (pagina vecchia o carrello strano) lo scontrino si stampa lo stesso,
// con i prezzi visti dal cliente e un avviso ben visibile.
function itemsAsSent(cart) {
  if (!Array.isArray(cart)) return [];
  return cart.slice(0, 60).filter(it => it && typeof it === "object").map(it => {
    const qty = Number.isInteger(it.qty) && it.qty > 0 && it.qty <= 50 ? it.qty : 1;
    const unit = Number.isFinite(it.unit) && it.unit >= 0 && it.unit < 1000 ? round2(it.unit) : 0;
    const list = (a) => (Array.isArray(a) ? a.slice(0, 30).map(x => plain(x, 50)).filter(Boolean) : []);
    if (it.type === "poke") {
      const sel = it.selected && typeof it.selected === "object" ? it.selected : {};
      return {
        qty, unit, title: `Poké personalizzata (${plain(it.size, 12)})`,
        rows: [{ label: "Posate", value: plain(it.cutlery, 20) }],
        groups: POKE_KEYS.map(([k, head]) => ({ head, items: list(sel[k]) })).filter(g => g.items.length)
      };
    }
    const rows = [];
    if (plain(it.choice, 50)) rows.push({ label: "Scelta", value: plain(it.choice, 50) });
    if (list(it.extras).length) rows.push({ label: "Varianti", value: list(it.extras).join(", ") });
    if (list(it.removed).length) rows.push({ label: "Senza", value: list(it.removed).join(", ") });
    if (list(it.added).length) rows.push({ label: "Aggiunte", value: list(it.added).join(", ") });
    const opt = plain(it.option, 50);
    return { qty, unit, title: plain(it.name, 70) + (opt ? " · " + opt : ""), rows, groups: [] };
  });
}

export async function salvaScontrino(req) {
  if (req.method !== "POST") return json({ error: "Metodo non consentito." }, 405);
  if (!fromOwnSite(req)) return json({ error: "Richiesta non consentita." }, 403);
  if (!(req.headers.get("content-type") || "").toLowerCase().startsWith("application/json")) return json({ error: "Formato non valido." }, 415);
  if (Number(req.headers.get("content-length") || 0) > MAX_BODY) return json({ error: "Richiesta troppo grande." }, 413);
  if (!ENV.KV) return json({ error: "Archivio non collegato." }, 503);

  let body;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY) throw new Error("troppo grande");
    body = JSON.parse(text);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("forma");
  } catch {
    return json({ error: "Richiesta non valida." }, 400);
  }
  if (!TOKEN.test(String(body.token || ""))) return json({ error: "Codice non valido." }, 400);
  if (!CODE.test(String(body.code || ""))) return json({ error: "Codice ordine non valido." }, 400);
  if (!has(MODES, body.mode)) return json({ error: "Modalità non valida." }, 400);
  const name = plain(body.name, 60);
  if (name.length < 2) return json({ error: "Manca il nome." }, 400);

  let items, fees = [], subtotal = null, total, warn = "", verified = true;
  const clientTotal = Number.isFinite(body.clientTotal) ? round2(body.clientTotal) : null;
  try {
    const order = priceOrder(body);
    items = order.lines.filter(l => !l.fee).map(l => ({ qty: l.qty, unit: l.unit, title: l.name, rows: l.rows || [], groups: l.groups || [] }));
    fees = order.lines.filter(l => l.fee).map(l => ({ label: l.name + (l.description ? ` (${l.description})` : ""), amount: round2(l.unit * l.qty) }));
    subtotal = order.subtotal;
    total = order.total;
    if (clientTotal != null && Math.abs(clientTotal - total) > 0.005) {
      warn = `Il cliente ha visto un totale diverso (€ ${eur(clientTotal)}). Qui il totale è ricalcolato dal listino.`;
    }
  } catch (e) {
    if (!e.expose) throw e;
    items = itemsAsSent(body.cart);
    if (!items.length) return json({ error: "Carrello vuoto." }, 400);
    total = clientTotal;
    verified = false;
    warn = "PREZZI DA VERIFICARE: il sito non è riuscito a ricalcolarli dal listino (pagina del cliente non aggiornata?).";
  }

  const when = body.when === "asap" || /^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.when || "")) ? body.when : "asap";
  const pay = body.payment && typeof body.payment === "object" ? body.payment : {};
  const model = {
    v: 1,
    code: body.code,
    created: nowRome(),
    mode: body.mode,
    table: WITH_TABLE.includes(body.mode) ? plain(body.table, 10) : "",
    address: body.mode === "domicilio" ? plain(body.address, 120) : "",
    zone: body.mode === "domicilio" ? plain(body.zone, 60) : "",
    bell: body.mode === "domicilio" ? plain(body.bell, 60) : "",
    when,
    name,
    payment: pay.method === "online"
      ? "Online con Banca Sella: verificare nel pannello della banca col codice ordine"
      : plain(pay.text, 140) || "-",
    allergies: plain(body.allergies, 400),     // allergeni toccati + testo del cliente
    notes: plain(body.notes, 300),
    alcohol: body.alcohol === true,
    items, fees, subtotal, total, warn, verified
  };

  const key = KEY(body.token);
  if (await ENV.KV.get(key)) return json({ error: "Codice già usato." }, 409);
  await ENV.KV.put(key, JSON.stringify(model), { expirationTtl: TTL_SECONDS });
  // Statistiche anonime: solo per ordini ricalcolati dal listino; un errore qui non blocca mai lo scontrino
  if (verified) {
    try { await recordOrder({ mode: body.mode, items, total }); } catch (e) { console.error("statistiche:", e && e.message); }
  }
  return json({ ok: true });
}

// ---------- Impaginazione dello scontrino ----------
// Misura della poké dal titolo "Poké personalizzata (Grande)" (vale anche per gli scontrini già salvati)
function pokeSize(it) {
  const m = /^Poké personalizzata \((Piccolo|Medio|Grande)\)$/.exec(String(it.title || ""));
  return m ? m[1] : "";
}

function blocksFor(m) {
  const B = [];
  const solid = { t: "rule", w: 1.4, pad: 5 };
  const field = (label, value) => B.push({ t: "text", text: [{ s: label + ": ", b: true }, { s: value }], size: 10.5, hang: 10 });

  B.push({ t: "text", text: [{ s: "BLEND", b: true }], size: 22, align: "center", lh: 1.1 });
  B.push({ t: "text", text: [{ s: "MARINA DI PISA", b: true }], size: 10, align: "center" });
  B.push({ t: "text", text: "Ordine online", size: 9.5, align: "center", gap: 1 });
  B.push(solid);
  B.push({ t: "row", left: "Ordine", right: [{ s: m.code, b: true }], size: 10.5 });
  B.push({ t: "row", left: "Ricevuto", right: m.created, size: 10.5 });
  B.push(solid);

  const pic = m.mode === "piccinino";          // da portare in un altro locale: tavolo su una riga sua, in grande
  const mode = MODES[m.mode].toUpperCase() + (!pic && WITH_TABLE.includes(m.mode) && m.table ? " · TAVOLO " + m.table : "");
  B.push({ t: "text", text: [{ s: mode, b: true }], size: pic ? 18 : 15, align: "center" });
  if (pic && m.table) B.push({ t: "text", text: [{ s: "TAVOLO " + m.table.toUpperCase(), b: true }], size: 18, align: "center" });
  B.push({ t: "text", text: [{ s: m.when === "asap" ? "PRIMA POSSIBILE" : "ORE " + m.when, b: true }], size: 12.5, align: "center", gap: 1 });
  B.push({ t: "rule", dash: true, pad: 5 });

  field("Cliente", m.name);
  if (m.mode === "domicilio") {
    field("Indirizzo", m.address + (m.zone ? " – " + m.zone : ""));
    if (m.bell) field("Citofono/piano", m.bell);
  }
  field("Pagamento", m.payment);
  if (m.notes) field("Note", m.notes);
  if (m.allergies) {
    B.push({ t: "box", w: 1.8, gap: 4, children: [
      { t: "text", text: [{ s: "ALLERGIE / INTOLLERANZE", b: true }], size: 11.5 },
      { t: "text", text: [{ s: m.allergies, b: true }], size: 11.5 }
    ] });
  } else {
    field("Allergie", "nessuna dichiarata");
  }
  if (m.alcohol) {
    B.push({ t: "box", w: 1.4, gap: 4, children: [{ t: "text", text: [{ s: "CONTIENE ALCOLICI: ", b: true }, { s: "verificare la maggiore età" }], size: 10.5 }] });
  }
  B.push(solid);

  m.items.forEach((it, n) => {
    if (n > 0) B.push({ t: "rule", dash: true, pad: 4, w: 0.6 });
    const size = pokeSize(it);
    if (size) {          // la misura della poké, in grande e in un riquadro: si legge al volo in cucina
      B.push({ t: "box", w: 2, p: 4, gap: 2, children: [
        { t: "text", text: [{ s: (it.qty > 1 ? it.qty + "x " : "") + "POKÉ " + size.toUpperCase(), b: true }], size: 19, align: "center", lh: 1.15 }
      ] });
    }
    B.push({ t: "row", left: [{ s: it.qty + "x " + (size ? "Poké personalizzata" : it.title), b: true }], right: [{ s: eur(it.unit * it.qty), b: true }], size: 11.5, gap: size ? 2 : 0 });
    if (it.qty > 1) B.push({ t: "text", text: eur(it.unit) + " cad.", size: 9.5, indent: 10 });
    it.rows.forEach(r => B.push({ t: "text", text: [{ s: r.label + ": ", b: true }, { s: r.value }], size: 10.5, indent: 10, hang: 10 }));
    it.groups.forEach(g => {
      B.push({ t: "text", text: [{ s: g.head, b: true }], size: 10, indent: 10, gap: 2 });
      g.items.forEach(i => B.push({ t: "text", text: "• " + i, size: 10.5, indent: 14, hang: 6.6 }));
    });
  });
  B.push(solid);

  if (m.subtotal != null) B.push({ t: "row", left: "Subtotale", right: eur(m.subtotal), size: 10.5 });
  m.fees.forEach(f => B.push({ t: "row", left: f.label, right: eur(f.amount), size: 10.5 }));
  if (m.total != null) B.push({ t: "row", left: [{ s: m.verified === false ? "TOTALE (dal cliente)" : "TOTALE", b: true }], right: [{ s: "€ " + eur(m.total), b: true }], size: m.verified === false ? 13 : 15, gap: 3 });
  if (m.warn) {
    B.push({ t: "box", w: 1.8, gap: 6, children: [{ t: "text", text: [{ s: "ATTENZIONE: ", b: true }, { s: m.warn }], size: 10 }] });
  }
  B.push({ t: "rule", w: 0.8, pad: 6 });
  B.push({ t: "text", text: (m.verified === false ? "" : "Totale ricalcolato dal listino del sito. ") + "Il locale conferma importo e orario rispondendo al cliente su WhatsApp.", size: 8.5, align: "center" });
  return B;
}

export function receiptFile(model) {
  return receiptPdf(blocksFor(model), "Scontrino " + model.code);
}

const PAGE_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow"
};
const notFound = () => new Response(
  `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Scontrino non disponibile</title></head>` +
  `<body style="font-family:system-ui,sans-serif;max-width:30rem;margin:3rem auto;padding:0 1.2rem;line-height:1.5;color:#1f2421">` +
  `<h1 style="font-size:1.3rem">Scontrino non disponibile</h1><p>Lo scontrino non esiste o è scaduto: si può stampare per 48 ore dall'ordine.</p>` +
  `<p>L'ordine completo resta comunque nel messaggio WhatsApp.</p></body></html>`,
  { status: 404, headers: PAGE_HEADERS });

const esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function base64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return btoa(bin);
}

// Pagina che si apre dal link nel messaggio. Sul telefono Android del locale manda SUBITO il PDF a RawBT
// (stampa diretta, senza Condividi): basta toccare il link su WhatsApp. Lo fa una sola volta per ordine
// in quella scheda, così tornando indietro non ristampa; il pulsante STAMPA serve per ristampare.
// Link nel formato ufficiale di RawBT: intent:…#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;
// (va dritto a RawBT, senza scegliere l'app). Se RawBT non c'è (es. il cliente apre il link), si resta qui.
const RAWBT_PKG = "ru.a402d.rawbtprinter";
const AUTO_PRINT_JS = `(function(){var a=document.getElementById("stampa");
if(!/Android/i.test(navigator.userAgent)){document.body.className="altro";return;}
var k="stampato:"+location.pathname,fatto=true;
try{fatto=sessionStorage.getItem(k)==="1";sessionStorage.setItem(k,"1");}catch(e){}
if(!fatto){document.body.className="invio";setTimeout(function(){document.body.className="";},4000);location.href=a.href;}})();`;

function printPage(model, token, pdf, origin) {
  const data = "data:application/pdf;base64," + base64(pdf);
  const back = encodeURIComponent(`${origin}/scontrino/${token}#fatto`);
  const intent = `intent:${data}#Intent;scheme=rawbt;package=${RAWBT_PKG};S.browser_fallback_url=${back};end;`;
  const nonce = base64(crypto.getRandomValues(new Uint8Array(16)));
  const when = model.when === "asap" ? "Prima possibile" : "Ore " + model.when;
  const total = model.total != null ? "€ " + eur(model.total) : "";
  const pezzi = model.items.reduce((n, it) => n + it.qty, 0);
  const poke = model.items.filter(pokeSize).map(it => (it.qty > 1 ? it.qty + "× " : "") + pokeSize(it)).join(", ");
  const html = `<!doctype html><html lang="it"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer">
<title>Stampa ${esc(model.code)}</title>
<style>
*{box-sizing:border-box}html,body{margin:0;height:100%}
body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#f4f1ea;color:#1f2421;display:flex;flex-direction:column;padding:16px;gap:14px;min-height:100%}
.info{background:#fff;border-radius:16px;padding:14px 16px;line-height:1.35}
.code{font-size:.85rem;color:#5b625e}.mode{font-size:1.35rem;font-weight:800;margin:2px 0}
.row{display:flex;justify-content:space-between;gap:10px;font-size:1rem}.row b{white-space:nowrap}
.allergie{margin-top:8px;border:2px solid #1f2421;border-radius:10px;padding:6px 10px;font-weight:700}
.poke{margin-top:6px;font-size:1.15rem;font-weight:800}
.print{flex:1;min-height:42vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;
background:#1f6b45;color:#fff;text-decoration:none;border-radius:22px;font-size:2.4rem;font-weight:800;letter-spacing:.02em;
box-shadow:0 8px 24px rgba(31,107,69,.35);-webkit-tap-highlight-color:transparent}
.print:active{transform:scale(.98);background:#185737}.print span{font-size:4rem;line-height:1}
.print small{font-size:1rem;font-weight:600;opacity:.85;text-align:center;padding:0 12px}
.stato{display:none}.invio .stato{display:block}.invio .pronto{display:none}
.solo-android{display:none}.altro .solo-android{display:block}.altro .print{opacity:.45;pointer-events:none}
.links{display:flex;justify-content:center;gap:22px;font-size:.95rem;padding:4px}.links a{color:#5b625e}
.note{text-align:center;font-size:.95rem;color:#5b625e;margin:0}
</style></head><body>
<div class="info">
<div class="code">Ordine ${esc(model.code)} · ricevuto ${esc(model.created)}</div>
<div class="mode">${esc(MODES[model.mode] || "")}${WITH_TABLE.includes(model.mode) && model.table ? " · Tavolo " + esc(model.table) : ""} · ${esc(when)}</div>
<div class="row"><span>${esc(model.name)}</span><b>${esc(total)}</b></div>
<div class="row"><span>${pezzi} ${pezzi === 1 ? "prodotto" : "prodotti"}</span><span>${esc(String(model.payment).slice(0, 40))}</span></div>
${poke ? `<div class="poke">Poké: ${esc(poke)}</div>` : ""}
${model.allergies ? `<div class="allergie">⚠ Allergie: ${esc(model.allergies)}</div>` : ""}
</div>
<a class="print" id="stampa" href="${intent}"><span>🖨️</span>STAMPA<small class="pronto">tocca per stampare (o ristampare) con RawBT</small><small class="stato">invio a RawBT…</small></a>
<p class="note solo-android">La stampa parte dal telefono Android del locale, con RawBT.</p>
<div class="links"><a href="rawbt:${data}">Altro metodo</a><a href="/scontrino/${token}.pdf">Apri il PDF</a></div>
<script nonce="${nonce}">${AUTO_PRINT_JS}</script>
</body></html>`;
  return new Response(html, {
    headers: Object.assign({}, PAGE_HEADERS, {
      "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
    })
  });
}

export async function stampaScontrino(req) {
  if (req.method !== "GET" && req.method !== "HEAD") return json({ error: "Metodo non consentito." }, 405);
  const last = new URL(req.url).pathname.replace(/\/+$/, "").split("/").pop();
  const wantPdf = last.endsWith(".pdf");
  const token = wantPdf ? last.slice(0, -4) : last;
  if (!TOKEN.test(token) || !ENV.KV) return notFound();
  const model = await ENV.KV.get(KEY(token), "json");
  if (!model || !CODE.test(String(model.code || ""))) return notFound();
  const pdf = receiptFile(model);
  if (!wantPdf) return printPage(model, token, pdf, new URL(req.url).origin);
  return new Response(req.method === "HEAD" ? null : pdf, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="Scontrino-${model.code}.pdf"`,
      "Content-Length": String(pdf.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow"
    }
  });
}
