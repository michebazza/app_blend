// Carrelli a caso, ma validi, con il totale calcolato dal server:   node prove/carrelli-a-caso.mjs 60 > carrelli.json
import { POKE_SIZES, POKE_DATA, MENU_SECTIONS } from "../worker/lib/listino.mjs";
import { priceOrder } from "../worker/lib/prezzi.mjs";
let seme = 20261231; const caso = () => (seme = (seme * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const n = (max) => Math.floor(caso() * max), uno = (a) => a[n(a.length)], alcuni = (a, max) => [...a].sort(() => caso() - .5).slice(0, n(Math.min(a.length, max) + 1));
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const ingredienti = (x) => Array.isArray(x.ing) ? x.ing : !x.desc || !x.desc.includes(",") ? [] : x.desc.replace(/\.\s*$/, "").split(/,\s*/).map(v => cap(v.trim())).filter(Boolean);
const aggiunte = POKE_DATA.filter(g => g.key !== "base").flatMap(g => g.items);
function riga() {
  if (caso() < .45) {
    const selected = Object.fromEntries(POKE_DATA.map(g => [g.key, alcuni(g.items, 7)])); if (!selected.base.length) selected.base = [uno(POKE_DATA[0].items)];
    return { type: "poke", size: uno(Object.keys(POKE_SIZES)), cutlery: uno(["Posate", "Bacchette", "Nessuna"]), selected, qty: 1 + n(4) };
  }
  const sec = uno(MENU_SECTIONS), item = uno(sec.items), o = item.options ? uno(item.options) : null, spec = (o && o.choose) || item.choose, xs = (o && o.extras) || item.extras;
  return { type: "menu", sec: sec.id, name: item.name, option: o ? o.name : "", choice: spec ? uno(spec.values) : "",
    removed: sec.removable ? alcuni(o ? ingredienti(o) : item.options ? [] : ingredienti(item), 4) : [], added: sec.customAdd ? alcuni(aggiunte, 5) : [], extras: xs ? xs.map(g => uno(g.values).name) : [], qty: 1 + n(5) };
}
const out = Array.from({ length: Number(process.argv[2] || 60) }, () => { const mode = uno(["asporto", "tavolo", "domicilio"]), cart = Array.from({ length: 1 + n(6) }, riga); return { mode, cart, totale: priceOrder({ mode, cart }).total }; });
console.log(JSON.stringify(out));
