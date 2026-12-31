// Statistiche ANONIME degli ordini, nell'archivio D1 di Cloudflare (binding BLEND_DB).
// Si salvano solo contatori: quanti ordini, quanti prodotti, quali ingredienti, in che giorno e fascia oraria.
// MAI nome, telefono, indirizzo, citofono, note, allergie, codice ordine, link dello scontrino o indirizzo IP:
// da questi numeri non si può risalire a nessuna persona, quindi si possono tenere senza scadenza.
// Se l'archivio non è collegato, gli ordini funzionano lo stesso e le statistiche semplicemente non si raccolgono.
import { ENV } from "./sicurezza.mjs";

const SCHEMA = [
  // ordini e incasso per giorno, ora (0-23) e modalità: solo conteggi
  `CREATE TABLE IF NOT EXISTS stat_ordini (giorno TEXT NOT NULL, ora INTEGER NOT NULL, modalita TEXT NOT NULL,
     ordini INTEGER NOT NULL DEFAULT 0, incasso_cent INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (giorno, ora, modalita))`,
  // prodotti venduti per giorno (variante = misura della poké o opzione del prodotto)
  `CREATE TABLE IF NOT EXISTS stat_prodotti (giorno TEXT NOT NULL, prodotto TEXT NOT NULL, variante TEXT NOT NULL,
     quantita INTEGER NOT NULL DEFAULT 0, incasso_cent INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (giorno, prodotto, variante))`,
  // scelte per giorno: ingredienti della poké per gruppo, varianti (latte, sciroppo…), "senza" e aggiunte
  `CREATE TABLE IF NOT EXISTS stat_scelte (giorno TEXT NOT NULL, gruppo TEXT NOT NULL, voce TEXT NOT NULL,
     volte INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (giorno, gruppo, voce))`
];
let ready = null;                                  // archivio in cui le tabelle ci sono già
async function schema(db) {
  if (ready === db) return;
  await db.batch(SCHEMA.map(s => db.prepare(s)));
  ready = db;
}

const db = () => ENV.DB;

// Giorno e ora in Italia
function romeParts(date = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23"
  }).formatToParts(date).map(x => [x.type, x.value]));
  return { giorno: `${p.year}-${p.month}-${p.day}`, ora: Number(p.hour) % 24 };
}
const cents = (n) => Math.round(Number(n || 0) * 100);
const clip = (s) => String(s || "").slice(0, 80);
const POKE = /^Poké personalizzata \((Piccolo|Medio|Grande)\)$/;

// Registra un ordine già controllato e ricalcolato dal server (righe del listino, non testo del cliente)
export async function recordOrder({ mode, items, total }) {
  const d = db();
  if (!d) return false;
  await schema(d);
  const { giorno, ora } = romeParts();
  const scelte = new Map(), prodotti = [];
  const add = (gruppo, voce, n) => { const k = JSON.stringify([clip(gruppo), clip(voce)]); scelte.set(k, (scelte.get(k) || 0) + n); };
  for (const it of items) {
    const qty = Math.max(1, Math.min(50, Number(it.qty) || 1));
    const m = POKE.exec(it.title);
    const [nome, variante] = m ? ["Poké", m[1]] : String(it.title).split(" · ");
    prodotti.push([clip(nome), clip(variante), qty, cents(it.unit) * qty]);
    for (const g of it.groups || []) for (const v of g.items) add(g.head, v, qty);
    for (const r of it.rows || []) {
      const many = r.label === "Senza" || r.label === "Aggiunte";
      (many ? String(r.value).split(", ") : [r.value]).forEach(v => add(r.label.toUpperCase(), v, qty));
    }
  }
  // Tre istruzioni in tutto, qualunque sia la grandezza dell'ordine (il piano gratuito ha un tetto di 50 per richiesta)
  await d.batch([
    d.prepare(`INSERT INTO stat_ordini (giorno, ora, modalita, ordini, incasso_cent) VALUES (?, ?, ?, 1, ?)
      ON CONFLICT (giorno, ora, modalita) DO UPDATE SET ordini = ordini + 1, incasso_cent = incasso_cent + excluded.incasso_cent`)
      .bind(giorno, ora, clip(mode), cents(total)),
    d.prepare(`INSERT INTO stat_prodotti (giorno, prodotto, variante, quantita, incasso_cent)
      SELECT ?1, json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), json_extract(value, '$[3]') FROM json_each(?2) WHERE true
      ON CONFLICT (giorno, prodotto, variante) DO UPDATE SET quantita = quantita + excluded.quantita, incasso_cent = incasso_cent + excluded.incasso_cent`)
      .bind(giorno, JSON.stringify(prodotti)),
    d.prepare(`INSERT INTO stat_scelte (giorno, gruppo, voce, volte)
      SELECT ?1, json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]') FROM json_each(?2) WHERE true
      ON CONFLICT (giorno, gruppo, voce) DO UPDATE SET volte = volte + excluded.volte`)
      .bind(giorno, JSON.stringify([...scelte].map(([k, n]) => [...JSON.parse(k), n])))
  ]);
  return true;
}

// Riepilogo per la pagina Gestione: ultimi N giorni (1 = oggi)
export async function readStats(giorni) {
  const d = db();
  if (!d) return { attive: false };
  await schema(d);
  const n = [1, 7, 30, 365].includes(giorni) ? giorni : 7;
  const fine = romeParts().giorno;
  const inizio = romeParts(new Date(Date.now() - (n - 1) * 86400000)).giorno;
  const range = [inizio, fine];
  const [tot, modi, ore, prodotti, scelte, giornoTop] = await d.batch([
    d.prepare(`SELECT COALESCE(SUM(ordini),0) AS ordini, COALESCE(SUM(incasso_cent),0) AS incasso FROM stat_ordini WHERE giorno BETWEEN ? AND ?`).bind(...range),
    d.prepare(`SELECT modalita, SUM(ordini) AS ordini, SUM(incasso_cent) AS incasso FROM stat_ordini WHERE giorno BETWEEN ? AND ? GROUP BY modalita ORDER BY ordini DESC`).bind(...range),
    d.prepare(`SELECT ora, SUM(ordini) AS ordini FROM stat_ordini WHERE giorno BETWEEN ? AND ? GROUP BY ora ORDER BY ora`).bind(...range),
    d.prepare(`SELECT prodotto, variante, SUM(quantita) AS quantita, SUM(incasso_cent) AS incasso FROM stat_prodotti WHERE giorno BETWEEN ? AND ?
               GROUP BY prodotto, variante ORDER BY quantita DESC, incasso DESC LIMIT 60`).bind(...range),
    d.prepare(`SELECT gruppo, voce, SUM(volte) AS volte FROM stat_scelte WHERE giorno BETWEEN ? AND ? GROUP BY gruppo, voce ORDER BY gruppo, volte DESC`).bind(...range),
    d.prepare(`SELECT giorno, SUM(ordini) AS ordini FROM stat_ordini WHERE giorno BETWEEN ? AND ? GROUP BY giorno ORDER BY ordini DESC LIMIT 1`).bind(...range)
  ]);
  const rows = (r) => (r && r.results) || [];
  const t = rows(tot)[0] || { ordini: 0, incasso: 0 };
  return {
    attive: true, giorni: n, dal: inizio, al: fine,
    ordini: Number(t.ordini), incasso: Number(t.incasso) / 100,
    modalita: rows(modi).map(r => ({ modalita: r.modalita, ordini: Number(r.ordini), incasso: Number(r.incasso) / 100 })),
    ore: rows(ore).map(r => ({ ora: Number(r.ora), ordini: Number(r.ordini) })),
    prodotti: rows(prodotti).map(r => ({ prodotto: r.prodotto, variante: r.variante, quantita: Number(r.quantita), incasso: Number(r.incasso) / 100 })),
    scelte: rows(scelte).map(r => ({ gruppo: r.gruppo, voce: r.voce, volte: Number(r.volte) })),
    giornoTop: rows(giornoTop)[0] ? { giorno: rows(giornoTop)[0].giorno, ordini: Number(rows(giornoTop)[0].ordini) } : null
  };
}
