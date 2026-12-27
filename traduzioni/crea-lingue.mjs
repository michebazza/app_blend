// Crea public/lingue/<codice>.json dai testi in traduzioni/*.txt.   Uso: node traduzioni/crea-lingue.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const QUI = path.dirname(fileURLToPath(import.meta.url)), OUT = path.join(QUI, "../public/lingue");
const LINGUE = ["en", "fr", "de", "es"], dict = Object.fromEntries(LINGUE.map(l => [l, {}])), errori = [];
for (const file of ["menu.txt", "pagina.txt"]) {
  readFileSync(path.join(QUI, file), "utf8").split("\n").forEach((riga, i) => {
    if (!riga.trim() || /^# /.test(riga)) return;
    const [it, ...tr] = riga.split(" | ").map(x => x.trim());
    if (tr.length !== LINGUE.length || tr.some(x => !x)) { errori.push(`${file}:${i + 1} servono 4 traduzioni: ${it}`); return; }
    LINGUE.forEach((l, k) => {
      if (Object.hasOwn(dict[l], it)) errori.push(`${file}:${i + 1} doppione: ${it}`);
      const v = tr[k] === "=" ? it.replace(/^#/, "") : tr[k].replace(/_$/, " ");
      if ([...new Set((it.match(/\{\w+\}/g) || []))].sort().join() !== [...new Set((v.match(/\{\w+\}/g) || []))].sort().join()) errori.push(`${file}:${i + 1} (${l}) graffe diverse: ${it}`);
      dict[l][it] = v;
    });
  });
}
// Una traduzione non può essere uguale a un altro testo italiano che si traduce in modo diverso
for (const l of LINGUE) for (const [k, v] of Object.entries(dict[l])) if (Object.hasOwn(dict[l], v) && dict[l][v] !== v) errori.push(`(${l}) "${k}" → "${v}" si confonde con un altro testo`);
if (errori.length) { console.error(errori.join("\n")); process.exit(1); }
mkdirSync(OUT, { recursive: true });
for (const l of LINGUE) writeFileSync(path.join(OUT, l + ".json"), JSON.stringify(dict[l]));
console.log("lingue create:", LINGUE.join(", "), "·", Object.keys(dict.en).length, "testi");
