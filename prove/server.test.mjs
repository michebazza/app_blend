// Prove del server, senza installare niente:   node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/index.mjs";
import { fintoCloudflare, fintaBanca, PIN } from "../strumenti/finto-cloudflare.mjs";
import { priceOrder } from "../worker/lib/prezzi.mjs";
import { clientKey, plainText, bankText } from "../worker/lib/sicurezza.mjs";
import { CATALOG } from "../worker/lib/catalogo.mjs";

console.warn = () => {}; console.error = () => {};
const SITO = "https://blend.nologohub.com", banca = fintaBanca();
const sito = (opz) => {
  const cf = fintoCloudflare(opz);
  const chiama = async (path, body, { ip = "1.2.3.4", method, headers = {} } = {}) => {
    const r = await worker.fetch(new Request(SITO + path, {
      method: method || (body === undefined ? "GET" : "POST"), body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
      headers: { "sec-fetch-site": "same-origin", "content-type": "application/json", "cf-connecting-ip": ip, ...headers }
    }), cf.env, cf.ctx);
    await Promise.all(cf.stato.attese.splice(0));
    const testo = await r.text();
    let d = null; try { d = JSON.parse(testo); } catch { /* pagina */ }
    return { status: r.status, d, testo, headers: r.headers };
  };
  return { ...cf, chiama };
};
const poke = (over = {}) => ({ type: "poke", size: "Medio", cutlery: "Posate", selected: { base: ["Riso sushi"], protein: ["Pollo"], veggy: ["Mais"], salsa: ["Teriyaki"], topping: ["Noci"] }, qty: 1, ...over });
const te = { type: "menu", sec: "caffetteria", name: "Tè caldo o tisana", qty: 1 };
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), x => "abcdefghijkmnpqrstuvwxyz23456789"[x & 31]).join("");
const scontrino = (over = {}) => ({ token: token(), code: "BL3112-2000-ABC", mode: "asporto", name: "Mario Rossi", when: "asap", payment: { method: "contanti", text: "Contanti al ritiro" }, cart: [poke()], clientTotal: priceOrder({ mode: "asporto", cart: [poke()], ...over }).total, ...over });

test("prezzi: misure, extra oltre il limite, supplementi", () => {
  const tot = (mode, cart) => priceOrder({ mode, cart }).total;
  assert.equal(tot("asporto", [poke()]), 12);
  assert.equal(tot("tavolo", [poke({ qty: 2 })]), 26);
  assert.equal(tot("domicilio", [poke()]), 14.5);
  assert.equal(tot("piccinino", [poke({ qty: 3 })]), 38);
  assert.equal(tot("asporto", [poke({ size: "Piccolo", selected: { base: ["Riso sushi", "Insalata"], protein: ["Pollo", "Uovo"], veggy: ["Mais", "Ceci", "Avocado", "Mango"], salsa: [], topping: [] } })]), 10 + 0.5 + 1 + 0.5 + 0.5 + 0.5);
});
test("prezzi: ordini manomessi rifiutati, 100 righe diverse accettate", () => {
  for (const c of [[], [poke({ qty: 0 })], [poke({ qty: 1.5 })], [poke({ size: "Gigante" })], [poke({ selected: { base: [] } })], [{ ...te, name: "Tè gratis" }], [{ ...te, extras: ["x"] }], Array(3).fill(poke({ qty: 40 }))])
    assert.throws(() => priceOrder({ mode: "asporto", cart: c }));
  assert.throws(() => priceOrder({ mode: "constructor", cart: [poke()] }));
  assert.equal(priceOrder({ mode: "asporto", cart: Array(100).fill(poke({ size: "Piccolo" })) }).total, 1000);
});

test("esauriti: due telefoni non si cancellano le modifiche a vicenda", async () => {
  const { chiama } = sito(), G = "/api/gestione";
  const { d: { pass } } = await chiama(G, { pin: PIN, ricorda: true, v: 2 });
  const [a, b, c] = CATALOG[0].items.map(x => x.id);
  await chiama(G, { pass, on: [a] });
  await chiama(G, { pass, on: [b, c] });                      // il secondo telefono non sa niente di "a"
  assert.deepEqual((await chiama("/api/esauriti")).d.ids.sort(), [a, b, c].sort());
  await chiama(G, { pass, off: [b] });
  assert.deepEqual((await chiama("/api/esauriti")).d.ids.sort(), [a, c].sort());
  assert.deepEqual((await chiama(G, { pass, ids: [b] })).d.ids, [b]);       // pagina vecchia: elenco intero
  assert.equal((await chiama(G, { pass, on: [a], off: [a] })).status, 400);
  assert.equal((await chiama(G, { pass, on: ["m|caffetteria|Inventato"] })).status, 400);
});
test("esauriti: il vecchio elenco in KV passa da solo in D1; con un archivio guasto si va avanti con l'altro", async () => {
  const { chiama, stato } = sito(), [a, b] = CATALOG[1].items.map(x => x.id);
  stato.kv.set("esauriti", JSON.stringify({ ids: [a, "roba|vecchia"] }));
  assert.deepEqual((await chiama("/api/esauriti")).d.ids, [a]);
  const { d: { pass } } = await chiama("/api/gestione", { pin: PIN, ricorda: true, v: 2 });
  stato.kvGiu = true;
  assert.deepEqual((await chiama("/api/gestione", { pass, on: [b] })).d.ids.sort(), [a, b].sort());
  stato.kvGiu = false;
  await chiama("/api/gestione", { pass, on: [b] });            // riallinea la copia
  stato.d1Giu = true;
  assert.deepEqual((await chiama("/api/esauriti")).d.ids.sort(), [a, b].sort());
  assert.equal((await chiama("/api/gestione", { pass, on: [b] })).status, 502);   // non si finge di aver salvato
  stato.kvGiu = true;
  assert.deepEqual((await chiama("/api/esauriti")).d, { ids: [] });
});
test("esauriti: con D1 lentissimo si risponde dalla copia, e lo scontrino si salva lo stesso", async () => {
  const { chiama, stato } = sito(), id = "p|protein|Pollo";
  const { d: { pass } } = await chiama("/api/gestione", { pin: PIN, ricorda: true, v: 2 }); await chiama("/api/gestione", { pass, on: [id] });
  stato.d1Lento = 6000; const t = Date.now();
  assert.deepEqual((await chiama("/api/esauriti")).d.ids, [id]); assert.ok(Date.now() - t < 3000);
  stato.d1Lento = 3000; const s = scontrino(), t2 = Date.now(); let quando = 0;
  const fine = chiama("/api/scontrino", s); while (!stato.kv.has("scontrino:" + s.token)) await new Promise(r => setTimeout(r, 50)); quando = Date.now() - t2;
  assert.ok(quando < 2600, "salvato dopo " + quando); await fine; stato.d1Lento = 0;
  assert.ok((await chiama("/scontrino/" + s.token)).testo.includes("Segnato come esaurito: Pollo."));
}, { timeout: 30000 });
test("esauriti senza D1 collegato: si usa solo KV", async () => {
  const { chiama } = sito({ d1: false }), [a, b] = CATALOG[2].items.map(x => x.id);
  const { d: { pass } } = await chiama("/api/gestione", { pin: PIN, ricorda: true, v: 2 });
  await chiama("/api/gestione", { pass, on: [a, b] }); await chiama("/api/gestione", { pass, off: [a] });
  assert.deepEqual((await chiama("/api/esauriti")).d.ids, [b]);
});

test("gestione: PIN, pass lungo e breve, pagine vecchie", async () => {
  const { chiama, azzera } = sito(), G = "/api/gestione";
  assert.equal((await chiama(G, { pin: "00000000" })).status, 401);
  const lungo = (await chiama(G, { pin: PIN, ricorda: true, v: 2 })).d, breve = (await chiama(G, { pin: PIN, ricorda: false, v: 2 })).d;
  assert.ok(lungo.until - Date.now() > 364 * 864e5); assert.ok(breve.until - Date.now() < 13 * 36e5); assert.equal(breve.ricorda, false);
  assert.equal((await chiama(G, { pass: breve.pass })).status, 200);
  assert.equal((await chiama(G, { pass: breve.pass.replace(/^\d{3}/, "999") })).status, 401);
  assert.equal((await chiama(G, { pin: PIN, ricorda: false })).d.pass, undefined);   // fino alla 1.17 un pass breve verrebbe salvato
  azzera(); assert.ok((await chiama(G, { pin: PIN, ricorda: true })).d.pass);
});
test("gestione: limiti per chi prova PIN (anche cambiando indirizzo IPv6) e larghi per il tablet", async () => {
  const { chiama } = sito(), G = "/api/gestione", stati = [];
  for (let i = 0; i < 10; i++) stati.push((await chiama(G, { pin: "0" }, { ip: `2a01:e11:1:2:${i}::${i}` })).status);
  assert.deepEqual(stati, [...Array(8).fill(401), 429, 429]);
  assert.equal((await chiama(G, { pin: PIN }, { ip: "2a01:e11:1:3::1" })).status, 200);
  const { d: { pass } } = await chiama(G, { pin: PIN, ricorda: true, v: 2 }), id = CATALOG[0].items[0].id;
  for (let i = 0; i < 30; i++) assert.equal((await chiama(G, i % 2 ? { pass, on: [id] } : { pass, off: [id] })).status, 200);
}, { timeout: 20000 });
test("gestione: freno generale sui PIN da tanti indirizzi diversi", async () => {
  const { chiama } = sito();
  const r = await Promise.all(Array.from({ length: 70 }, (_, i) => chiama("/api/gestione", { pin: "0" }, { ip: "10.0.0." + i })));
  assert.equal(r.filter(x => x.status === 429).length, 10);
});
test("chiave del limite: IPv4 intero, IPv6 per rete /64", () => {
  const k = (ip) => clientKey(new Request(SITO, { headers: { "cf-connecting-ip": ip } }));
  assert.equal(k("93.44.1.2"), "93.44.1.2"); assert.equal(k("::ffff:93.44.1.2"), "::ffff:93.44.1.2");
  assert.equal(k("2A01:0e11:0001:0002:aaaa:bbbb:cccc:dddd"), "2a01:e11:1:2::/64"); assert.equal(k("2a01:e11:1:2::5"), "2a01:e11:1:2::/64");
  assert.equal(k("2a01::5"), "2a01:0:0:0::/64"); assert.notEqual(k("2a01:e11:1:3::5"), k("2a01:e11:1:2::5"));
});

test("scontrino: pagina di stampa con il pagamento per intero, PDF, avvisi", async () => {
  const { chiama } = sito(), pay = "Contanti alla consegna (paga con € 50,00, resto € 35,50)";
  const s = scontrino({ mode: "domicilio", address: "Via Prova 1", payment: { method: "contanti", text: pay } });
  assert.equal((await chiama("/api/scontrino", s)).status, 200);
  const p = await chiama("/scontrino/" + s.token);
  assert.equal(p.status, 200); assert.ok(p.testo.includes(pay)); assert.ok(p.testo.includes("€ 14,50")); assert.ok(!p.testo.includes("ATTENZIONE"));
  assert.ok((await chiama(`/scontrino/${s.token}.pdf`)).testo.startsWith("%PDF-1.4"));
  assert.equal((await chiama("/api/scontrino", s)).status, 409);                      // un link non si sovrascrive
  const { d: { pass } } = await chiama("/api/gestione", { pin: PIN, ricorda: true, v: 2 });
  await chiama("/api/gestione", { pass, on: ["p|protein|Pollo"] });
  const t = scontrino({ clientTotal: 11 }); await chiama("/api/scontrino", t);
  const q = (await chiama("/scontrino/" + t.token)).testo;
  assert.ok(q.includes("Segnato come esaurito: Pollo.")); assert.ok(q.includes("totale diverso (€ 11,00)"));
});
test("ingrediente esaurito aggiunto a un piatto: avviso sullo scontrino e niente pagamento online", async () => {
  const { chiama } = sito(), piatto = { type: "menu", sec: "poke-proposte", name: "Manushi", added: ["Feta"], qty: 1 };
  const { d: { pass } } = await chiama("/api/gestione", { pin: PIN, ricorda: true, v: 2 }); await chiama("/api/gestione", { pass, on: ["p|protein|Feta"] });
  const s = scontrino({ cart: [piatto] }); await chiama("/api/scontrino", s);
  assert.ok((await chiama("/scontrino/" + s.token)).testo.includes("Segnato come esaurito: Feta."));
  const paga = (cart) => chiama("/api/crea-pagamento", { mode: "asporto", name: "Mario Rossi", email: "mario@esempio.it", cart });
  const r = await paga([piatto]); assert.equal(r.status, 409); assert.ok(r.d.error.includes("Feta"));
  assert.equal((await paga([{ ...piatto, added: [] }])).status, 200);
});
test("scontrino: errori leggibili da una persona", async () => {
  const { chiama } = sito(), T = "/scontrino/" + "a".repeat(20);
  const n = await chiama(T); assert.equal(n.status, 404); assert.match(n.headers.get("content-type"), /text\/html/);
  for (let i = 0; i < 29; i++) await chiama(T);
  const r = await chiama(T); assert.equal(r.status, 429); assert.ok(r.testo.includes("aspetta un minuto")); assert.match(r.headers.get("content-type"), /text\/html/);
});
test("statistiche: ordini grandi contati, una volta sola se il cliente rimanda lo stesso ordine", async () => {
  const { chiama, azzera } = sito();
  const V = ["Pomodorini", "Ceci", "Edamame", "Mais", "Carote", "Cetrioli", "Avocado", "Mango"], T = ["Noci", "Nocciole", "Semi di zucca"], S = ["Teriyaki", "Maionese", "Yogurt greco"];
  const cart = Array.from({ length: 60 }, (_, i) => poke({ selected: { base: ["Riso sushi"], protein: ["Pollo"], veggy: [V[i % 8], V[(i + 3) % 8]], salsa: [S[i % 3]], topping: [T[i % 3]] } }));
  const s = scontrino({ cart }); assert.equal((await chiama("/api/scontrino", s)).status, 200);
  await chiama("/api/scontrino", { ...scontrino({ cart }), ancora: true });
  await chiama("/api/scontrino", scontrino({ cart: [te] }));
  const { d: { pass } } = await chiama("/api/gestione", { pin: PIN, ricorda: true, v: 2 }); azzera();
  const { d } = await chiama("/api/gestione", { pass, stats: 1 });
  assert.equal(d.ordini, 2, JSON.stringify(d).slice(0, 300)); assert.equal(d.prodotti.find(p => p.prodotto === "Poké").quantita, 60);
  assert.equal(d.scelte.find(x => x.voce === "Pollo").volte, 60); assert.equal(d.scelte.filter(x => x.gruppo === "VEGGY").reduce((a, x) => a + x.volte, 0), 120);
});

test("pagamento online: importo e codice del server, ricevuta firmata, niente esauriti", async () => {
  const { chiama } = sito();
  const r = (await chiama("/api/crea-pagamento", { mode: "asporto", name: "Mario <b>Rossi", email: "m@esempio.it", cart: [poke()], total: 0.01, orderCode: "BL0000-0000-AAAAAA" })).d;
  assert.equal(r.total, 12); assert.match(r.orderCode, /^BL\d{4}-\d{4}-[A-Z2-9]{6}$/); assert.equal(banca.last.amount, "12.00"); assert.equal(banca.last.buyerName, "Mario bRossi");
  const v = (extra) => chiama(`/api/verifica-pagamento?ordine=${r.orderCode}&importo=1200&r=${encodeURIComponent(r.receipt)}${extra || ""}`);
  assert.equal((await v()).d.paid, false);
  banca.paid[r.orderCode] = "12.00"; assert.equal((await v()).d.paid, true);
  banca.paid[r.orderCode] = "1.00"; assert.equal((await v()).d.paid, false);
  assert.equal((await chiama(`/api/verifica-pagamento?ordine=${r.orderCode}&importo=1&r=${encodeURIComponent(r.receipt)}`)).status, 403);
});
test("richieste da altri siti, formati e metodi sbagliati", async () => {
  const { chiama } = sito();
  for (const p of ["/api/crea-pagamento", "/api/gestione", "/api/scontrino"]) {
    assert.equal((await chiama(p, {}, { headers: { "sec-fetch-site": "cross-site" } })).status, 403);
    assert.equal((await chiama(p, "{", {})).status, 400); assert.equal((await chiama(p, "[]", {})).status, 400);
    assert.equal((await chiama(p, "x".repeat(70000))).status, 413); assert.equal((await chiama(p)).status, 405);
    assert.equal((await chiama(p, "{}", { headers: { "content-type": "text/plain" } })).status, 415);
  }
  assert.equal((await chiama("/api/constructor")).status, 404);
});
test("testo del cliente: niente caratteri invisibili né emoji tagliate a metà", () => {
  assert.equal(plainText("a\u200Bb\u202Ec\u0007 d", 50), "abc d"); assert.equal(plainText("abc😀", 4), "abc"); assert.equal(bankText("<i>O'Neil</i>", 50), "iONeil/i"); assert.equal(plainText({}, 5), "");
});
