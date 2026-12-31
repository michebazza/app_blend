// Legge traduzioni/*.txt e prepara i testi di ogni lingua. I file public/lingue/*.json li scrive strumenti/pubblica.mjs.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const QUI = path.dirname(fileURLToPath(import.meta.url));
export const LINGUE = ["en", "fr", "de", "es"];

// Restituisce { testi: { en: {italiano: traduzione, …}, … }, errori: [...] }
export function leggiTraduzioni() {
  const testi = Object.fromEntries(LINGUE.map(l => [l, {}])), errori = [];
  const graffe = (t) => [...new Set(t.match(/\{\w+\}/g) || [])].sort().join();
  for (const file of ["menu.txt", "pagina.txt"]) {
    readFileSync(path.join(QUI, file), "utf8").split("\n").forEach((riga, i) => {
      if (!riga.trim() || /^# /.test(riga)) return;
      const [it, ...tr] = riga.split(" | ").map(x => x.trim()), dove = `traduzioni/${file}:${i + 1}`;
      if (tr.length !== LINGUE.length || tr.some(x => !x)) { errori.push(`${dove} servono 4 traduzioni: ${it}`); return; }
      LINGUE.forEach((l, k) => {
        if (Object.hasOwn(testi[l], it)) errori.push(`${dove} doppione: ${it}`);
        const v = tr[k] === "=" ? it.replace(/^#/, "") : tr[k].replace(/_$/, " ");
        if (graffe(it) !== graffe(v)) errori.push(`${dove} (${l}) graffe diverse: ${it}`);
        testi[l][it] = v;
      });
    });
  }
  // Una traduzione non può essere uguale a un altro testo italiano che si traduce in modo diverso
  for (const l of LINGUE) for (const [k, v] of Object.entries(testi[l])) if (Object.hasOwn(testi[l], v) && testi[l][v] !== v) errori.push(`(${l}) "${k}" → "${v}" si confonde con un altro testo`);
  return { testi, errori };
}
