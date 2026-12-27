// Da lanciare a ogni versione, dopo aver cambiato APP_VERSION in public/app.js:   node strumenti/pubblica.mjs
// Crea i file con il numero di versione nel nome (app-1.2.3.js, styles-1.2.3.css, gestione-1.2.3.js) e aggiorna i
// riferimenti nelle pagine e nel service worker. Così una pagina salvata su un telefono usa SEMPRE il suo codice:
// pagina vecchia e codice nuovo non si possono più mescolare. Le versioni precedenti restano sul sito per chi le ha ancora.
import { readFileSync, writeFileSync, copyFileSync, readdirSync, unlinkSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const PUB = path.join(path.dirname(fileURLToPath(import.meta.url)), "../public");
const f = (n) => path.join(PUB, n), read = (n) => readFileSync(f(n), "utf8");
const V = /APP_VERSION = "(\d+(?:\.\d+)+)"/.exec(read("app.js"))[1];
const TIENI = 12;                                         // quante versioni lasciare sul sito
const swap = (text, re, to, min = 1) => {
  let n = 0; const out = text.replace(re, () => { n++; return to; });
  if (n < min) throw new Error("Non trovato: " + re);
  return out;
};
const FILES = [["app", "js"], ["styles", "css"], ["gestione", "js"]];
for (const [n, e] of FILES) copyFileSync(f(`${n}.${e}`), f(`${n}-${V}.${e}`));

let s = read("index.html");
s = swap(s, /<html lang="it"(?: data-v="[^"]*")?>/, `<html lang="it" data-v="${V}">`);
s = swap(s, /href="styles(?:-[\d.]+)?\.css"/g, `href="styles-${V}.css"`, 2);
s = swap(s, /src="app(?:-[\d.]+)?\.js"/, `src="app-${V}.js"`);
writeFileSync(f("index.html"), s);
s = read("gestione.html");
s = swap(s, /<html lang="it"(?: data-v="[^"]*")?>/, `<html lang="it" data-v="${V}">`);
s = swap(s, /href="styles(?:-[\d.]+)?\.css"/, `href="styles-${V}.css"`);
s = swap(s, /src="gestione(?:-[\d.]+)?\.js"/, `src="gestione-${V}.js"`);
writeFileSync(f("gestione.html"), s);
s = read("sw.js");
s = swap(s, /const VERSION = "[^"]*";/, `const VERSION = "${V}";`);
writeFileSync(f("sw.js"), s);

const num = (v) => v.split(".").map(Number), cmp = (a, b) => { for (let i = 0; i < 4; i++) { const d = (b[i] || 0) - (a[i] || 0); if (d) return d; } return 0; };
for (const [n, e] of FILES) {
  const re = new RegExp(`^${n}-([\\d.]+)\\.${e}$`);
  readdirSync(PUB).map(x => re.exec(x)).filter(Boolean).sort((a, b) => cmp(num(a[1]), num(b[1]))).slice(TIENI).forEach(m => unlinkSync(f(m[0])));
}
console.log("Versione " + V + " pronta.");
