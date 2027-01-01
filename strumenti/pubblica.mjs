// Prepara il sito da mettere online. Si lancia dopo ogni modifica:
//
//   node strumenti/pubblica.mjs                controlla tutto e riscrive i file di public/
//   node strumenti/pubblica.mjs --controlla    controlla e basta
//
// Si modificano SOLO sito/ (pagine, codice, stile) e traduzioni/. Da lì questo programma crea:
//   public/app-<versione>.js, styles-…, gestione-…, lingue/<lingua>-<versione>.json   compattati, con il numero nel nome
//   public/index.html, gestione.html, sw.js, _headers                                 con i riferimenti e le impronte giuste
//   worker/lib/listino.mjs                                                            il listino del server, dagli stessi dati
// Ogni pagina chiama i file della sua versione: una pagina vecchia rimasta su un telefono non si mescola mai con il codice
// nuovo. I file delle ultime versioni restano sul sito per chi le ha ancora. Se un controllo non passa, non scrive niente.
import { readFileSync, writeFileSync, readdirSync, unlinkSync, existsSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { leggiTraduzioni, LINGUE } from "../traduzioni/crea-lingue.mjs";

const BASE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const p = (...x) => path.join(BASE, ...x), leggi = (...x) => readFileSync(p(...x), "utf8");
const TIENI = 12;                                          // quante versioni lasciare sul sito
const SOLO_CONTROLLI = process.argv.includes("--controlla"), RISCRIVI = process.argv.includes("--riscrivi");
const errori = [], avvisi = [];

// ---------- Sorgenti ----------
const src = { app: leggi("sito/app.js"), css: leggi("sito/styles.css"), gest: leggi("sito/gestione.js"), html: leggi("sito/index.html"), gestHtml: leggi("sito/gestione.html"), sw: leggi("sito/sw.js"), headers: leggi("sito/_headers") };
const V = /APP_VERSION = "(\d+(?:\.\d+)+)"/.exec(src.app)?.[1];
if (!V) throw new Error('Manca APP_VERSION = "…" in sito/app.js');

// ---------- Dati del menu (la prima parte di sito/app.js: solo dati, niente pagina) ----------
const taglia = (da, a) => { const i = src.app.indexOf(da), j = src.app.indexOf(a, i); if (i < 0 || j < 0) throw new Error("Non trovo in sito/app.js: " + da); return src.app.slice(i, j + a.length).trim(); };
const inizio = src.app.indexOf("const CONFIG = {"), fine = src.app.indexOf("//  STRUMENTI");
const dati = new Function(src.app.slice(inizio, src.app.lastIndexOf("\n  // ====", fine)) + "\nreturn { CONFIG, POKE_SIZES, POKE_DATA, MENU_SECTIONS, MENU_INFO, ADD_INFO, SURGELATI, PICCANTI, DIETA, AL };")();

// ---------- Controlli ----------
// 1. Ogni elemento della pagina usato dal codice deve esistere (altrimenti il sito si blocca all'avvio)
for (const [nome, js, html] of [["app.js", src.app, src.html], ["gestione.js", src.gest, src.gestHtml]]) {
  const ci = new Set([...(html + js).matchAll(/\bid(?:="|: ")([\w-]+)"/g)].map(m => m[1]));
  for (const m of js.matchAll(/(?:\$|getElementById)\("([\w-]+)"\)/g)) if (!ci.has(m[1])) errori.push(`${nome} usa l'elemento "${m[1]}", che nella pagina non c'è`);
}
for (const [nome, html] of [["index.html", src.html], ["gestione.html", src.gestHtml]]) {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  ids.filter((x, i) => ids.indexOf(x) !== i).forEach(x => errori.push(`${nome}: due elementi con lo stesso nome "${x}"`));
}
// 2. Menu: prezzi, nomi doppi, foto che esistono davvero, indicazioni (allergeni, diete…) riferite a piatti che esistono
const chiavi = new Set();
for (const sec of dati.MENU_SECTIONS) {
  const nomi = new Set();
  for (const it of sec.items) {
    const dove = `${sec.title} › ${it.name}`;
    if (nomi.has(it.name)) errori.push(`${dove}: nome doppio`); nomi.add(it.name);
    if (it.img && !existsSync(p("public", it.img))) errori.push(`${dove}: manca la foto public/${it.img}`);
    const opz = it.options || [null];
    if (new Set(opz.map(o => o && o.name)).size !== opz.length) errori.push(`${dove}: variante doppia`);
    chiavi.add(it.name);
    for (const o of opz) {
      const prezzo = o ? o.price : it.price;
      if (!(prezzo > 0 && prezzo < 200)) errori.push(`${dove}${o ? " · " + o.name : ""}: prezzo non valido (${prezzo})`);
      if (o) chiavi.add(`${it.name}|${o.name}`);
      const spec = (o && o.choose) || it.choose;
      (spec ? spec.values : []).forEach(v => { chiavi.add(`${it.name}::${v}`); if (o) chiavi.add(`${it.name}|${o.name}::${v}`); });
    }
  }
}
for (const [nome, elenco] of [["allergeni (MENU_INFO)", Object.keys(dati.MENU_INFO)], ["surgelati", [...dati.SURGELATI]], ["piccanti", [...dati.PICCANTI]], ["diete", Object.keys(dati.DIETA)]])
  elenco.filter(k => !chiavi.has(k)).forEach(k => errori.push(`${nome}: "${k}" non corrisponde a nessun prodotto`));
const aggiunte = new Set(dati.POKE_DATA.filter(g => g.key !== "base").flatMap(g => g.items));
Object.keys(dati.ADD_INFO).filter(k => !aggiunte.has(k)).forEach(k => errori.push(`allergeni delle aggiunte (ADD_INFO): "${k}" non è un ingrediente delle poké`));
// "?" in fondo = elenco da completare; ogni altra sigla deve esistere
const daCompletare = [];
for (const [k, v] of [...Object.entries(dati.MENU_INFO), ...Object.entries(dati.ADD_INFO)]) {
  const sigle = v.split(/\s+/).filter(Boolean), aperto = sigle.at(-1) === "?";
  (aperto ? sigle.slice(0, -1) : sigle).filter(c => !dati.AL[c]).forEach(c => errori.push(`allergeni di "${k}": sigla sconosciuta "${c}"`));
  if (new Set(sigle).size !== sigle.length) errori.push(`allergeni di "${k}": una sigla è scritta due volte`);
  if (aperto && Object.hasOwn(dati.MENU_INFO, k)) daCompletare.push(k);
}
// Un piatto con un'aggiunta tra i suoi ingredienti non può dichiarare meno allergeni di quell'ingrediente da solo
for (const sec of dati.MENU_SECTIONS) for (const it of sec.items) for (const o of it.options || [null]) {
  const nome = o ? `${it.name}|${o.name}` : it.name, riga = dati.MENU_INFO[nome] ?? dati.MENU_INFO[it.name], testo = (o || it).ing || ((o || it).desc || "").split(/,\s*|\.$/);
  if (riga === undefined && !((o && o.choose) || it.choose)) daCompletare.push(nome);
  if (riga === undefined || !sec.removable) continue;
  for (const x of testo.map(t => t.trim().toLowerCase()).filter(Boolean)) {
    const ing = Object.keys(dati.ADD_INFO).find(k => k.toLowerCase() === x);
    if (ing) dati.ADD_INFO[ing].split(/\s+/).filter(c => c && c !== "?" && !riga.split(/\s+/).includes(c)).forEach(c => errori.push(`allergeni di "${it.name}${o ? " · " + o.name : ""}": c'è ${ing} ma manca ${dati.AL[c]}`));
  }
}
if (SOLO_CONTROLLI && daCompletare.length) console.log(`Allergeni da completare con il locale: ${daCompletare.join(", ")}.`);
// 3. Il numero WhatsApp dell'avviso di guasto (scritto nella pagina, perché serve quando il codice non parte)
const numeri = [...src.html.matchAll(/wa\.me\/(\d+)/g)].map(m => m[1]);
if (!numeri.length || numeri.some(n => n !== dati.CONFIG.whatsappNumber)) errori.push("Il numero WhatsApp in sito/index.html (avviso di guasto) è diverso da quello in sito/app.js");
// 4. Traduzioni
const { testi, errori: erroriLingue } = leggiTraduzioni();
errori.push(...erroriLingue);
{
  const daTradurre = new Set();
  dati.MENU_SECTIONS.forEach(s => s.items.forEach(i => [i, ...(i.options || [])].forEach(x => { daTradurre.add(x.name); if (x.desc) daTradurre.add(x.desc); })));
  dati.POKE_DATA.forEach(g => { daTradurre.add(g.label); g.items.forEach(x => daTradurre.add(x)); });
  [...daTradurre].filter(t => !Object.hasOwn(testi.en, t)).forEach(t => avvisi.push(`senza traduzione (si vedrà in italiano): ${t}`));
}
// 5. Versione: descritta in VERSIONI.md, e mai due contenuti diversi con lo stesso numero (i telefoni terrebbero il vecchio)
if (!new RegExp(`^## ${V.replace(/\./g, "\\.")}(?!\\.?\\d)`, "m").test(leggi("VERSIONI.md"))) errori.push(`VERSIONI.md non parla della versione ${V}`);

// ---------- Creazione dei file ----------
const compatta = (() => {
  const req = createRequire(import.meta.url);
  for (const dove of [process.env.BLEND_ESBUILD, "esbuild", "/opt/npm-tools/node_modules/esbuild"].filter(Boolean)) {
    try {
      const es = req(dove);
      return (codice, loader, target) => es.transformSync(codice, { loader, minify: true, charset: "utf8", legalComments: "none", target }).code.trim();
    } catch { /* si prova il prossimo */ }
  }
  avvisi.push("esbuild non trovato: i file restano com'erano scritti. Il sito funziona uguale, ma pesa circa un terzo in più.");
  return (codice) => codice;
})();
const JS = ["es2020"], CSS = ["safari14", "chrome90", "firefox90"];
const firma = (f, a, b) => `${a} BLEND ${V} · file creato da strumenti/pubblica.mjs: si modifica sito/${f} ${b}\n`;
const impronta = (t) => `'sha256-${createHash("sha256").update(t, "utf8").digest("base64")}'`;

const out = new Map();                                      // percorso → contenuto
const app = firma("app.js", "/*", "*/") + compatta(src.app, "js", JS) + "\n";
const css = firma("styles.css", "/*", "*/") + compatta(src.css, "css", CSS) + "\n";
const gest = firma("gestione.js", "/*", "*/") + compatta(src.gest, "js", JS) + "\n";
out.set(`public/app-${V}.js`, app).set(`public/styles-${V}.css`, css).set(`public/gestione-${V}.js`, gest);
out.set("public/app.js", app).set("public/styles.css", css).set("public/gestione.js", gest);   // per le pagine salvate prima della 1.16.2 e per 404.html
for (const l of LINGUE) {
  const t = JSON.stringify(testi[l]);
  out.set(`public/lingue/${l}-${V}.json`, t).set(`public/lingue/${l}.json`, t);                // senza numero: per le pagine fino alla 1.17
}
const LOGO = "data:image/webp;base64," + readFileSync(p("sito/grafica/logo-caricamento.webp")).toString("base64");
const impronte = { script: [], style: [] };
// Fuori da script e stili si tolgono commenti e rientri; gli script e gli stili scritti nella pagina si compattano, e la loro
// impronta va in _headers: il browser esegue solo quelli
const pagina = (html) => html.replaceAll("{V}", V).split(/(<(?:style|script)>[\s\S]*?<\/(?:style|script)>)/).map(pezzo => {
  const m = /^<(style|script)>([\s\S]*)<\/\1>$/.exec(pezzo);
  if (!m) return pezzo.replace(/<!--[\s\S]*?-->/g, "").replace(/\n\s*/g, "\n");
  const x = m[1] === "style" ? compatta(m[2], "css", CSS) : compatta(m[2], "js", ["es5"]);
  impronte[m[1]].push(impronta(x));
  return `<${m[1]}>${x}</${m[1]}>`;
}).join("").replaceAll("{LOGO}", LOGO);
out.set("public/index.html", pagina(src.html)).set("public/gestione.html", pagina(src.gestHtml));
out.set("public/sw.js", firma("sw.js", "/*", "*/") + compatta(src.sw.replaceAll("{V}", V), "js", JS) + "\n");
out.set("public/_headers", src.headers.replace("{SCRIPT}", impronte.script.join(" ")).replace("{STYLE}", impronte.style.join(" ")));
const num = (chiave) => new RegExp(chiave + String.raw`:\s*([\d.]+)`).exec(src.app)[1];
out.set("worker/lib/listino.mjs", `// FILE CREATO da strumenti/pubblica.mjs con i dati di sito/app.js: non modificarlo a mano.
export const FEES = {
  deliveryFee: ${num("deliveryFee")},
  eatInFeePerPoke: ${num("eatInFeePerPoke")},
  deliveryMinOrder: ${num("deliveryMinOrder")},
  deliveryZones: ${JSON.stringify(dati.CONFIG.deliveryZones)},
  premiumCountsInLimit: ${dati.CONFIG.premiumCountsInLimit},
  piccininoFee: ${num("piccininoFee")},
  piccininoActive: ${/^\d{8,15}$/.test(dati.CONFIG.piccininoNumber)}
};

export ${taglia("const POKE_SIZES = {", "\n  };")}

export ${taglia("const POKE_DATA = [", "\n  ];")}

export ${taglia("const MENU_SECTIONS = [", "\n  ];")}
`);

// ---------- Controlli sul risultato ----------
for (const f of ["public/index.html", "public/gestione.html", "public/sw.js", "public/_headers"]) if (/\{(V|LOGO|SCRIPT|STYLE)\}/.test(out.get(f))) errori.push(`${f}: è rimasto un segnaposto da sostituire`);
for (const f of ["public/index.html", "public/gestione.html"]) for (const m of out.get(f).matchAll(/(?:href|src)="([^":#?]+\.[a-z]+)"/g)) if (!out.has("public/" + m[1]) && !existsSync(p("public", m[1]))) errori.push(`${f} chiede ${m[1]}, che non c'è`);
for (const f of ["public/index.html", "public/gestione.html"]) for (const m of out.get(f).matchAll(/<(script|style)>([\s\S]*?)<\/\1>/g)) if (!out.get("public/_headers").includes(impronta(m[2]))) errori.push(`${f}: un blocco <${m[1]}> non ha la sua impronta in _headers, il browser lo rifiuterebbe`);
for (const [f, t] of out) if (/\.(js|mjs)$/.test(f)) { try { new Function(t.replace(/^export /gm, "")); } catch (e) { errori.push(`${f}: ${e.message}`); } }
if (!RISCRIVI) for (const f of [`public/app-${V}.js`, `public/styles-${V}.css`, `public/gestione-${V}.js`]) {
  let online = null;
  try { online = execFileSync("git", ["show", "HEAD:" + f], { cwd: BASE, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1e8 }); } catch { /* versione mai consegnata */ }
  if (online !== null && online !== out.get(f)) { errori.push(`La versione ${V} è già stata consegnata con un contenuto diverso: aumentare APP_VERSION in sito/app.js`); break; }
}

avvisi.forEach(x => console.warn("  avviso  " + x));
if (errori.length) { errori.forEach(x => console.error("  ERRORE  " + x)); console.error(`Versione ${V}: ${errori.length} problemi, non ho scritto niente.`); process.exit(1); }
if (SOLO_CONTROLLI) { console.log(`Versione ${V}: controlli superati.`); process.exit(0); }

mkdirSync(p("public/lingue"), { recursive: true });
for (const [f, t] of out) writeFileSync(p(f), t);
// Restano i file delle ultime versioni
const cmp = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 4; i++) { const d = (y[i] || 0) - (x[i] || 0); if (d) return d; } return 0; };
for (const [cart, re] of [["public", /^(app)-([\d.]+)\.js$/], ["public", /^(styles)-([\d.]+)\.css$/], ["public", /^(gestione)-([\d.]+)\.js$/], ...LINGUE.map(l => ["public/lingue", new RegExp(`^(${l})-([\\d.]+)\\.json$`)])])
  readdirSync(p(cart)).map(x => re.exec(x)).filter(Boolean).sort((a, b) => cmp(a[2], b[2])).slice(TIENI).forEach(m => unlinkSync(p(cart, m[0])));
const kb = (f) => Math.round(Buffer.byteLength(out.get(f)) / 1024) + " KB";
console.log(`Versione ${V} pronta in public/: codice ${kb(`public/app-${V}.js`)}, stile ${kb(`public/styles-${V}.css`)}, pagina ${kb("public/index.html")}.`);
