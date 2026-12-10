// Elenco di ciò che il locale può segnare come "esaurito": prodotti del menu (o singole varianti)
// e ingredienti delle poké. Codici uguali a quelli usati dalla pagina (app.js).
import { POKE_DATA, MENU_SECTIONS } from "./listino.mjs";

export const CATALOG = [];
for (const sec of MENU_SECTIONS) {
  const group = { title: sec.title, items: [] };
  for (const item of sec.items) {
    if (item.options) for (const o of item.options) group.items.push({ id: `m|${sec.id}|${item.name}|${o.name}`, label: `${item.name} · ${o.name}` });
    else group.items.push({ id: `m|${sec.id}|${item.name}`, label: item.name });
  }
  CATALOG.push(group);
}
for (const g of POKE_DATA) {
  CATALOG.push({ title: "Poké · " + g.label, items: g.items.map(i => ({ id: `p|${g.key}|${i}`, label: i })) });
}
export const CATALOG_IDS = new Map(CATALOG.flatMap(g => g.items.map(x => [x.id, x.label])));

// Codici di ciò che c'è in un carrello già controllato da priceOrder
export function cartIds(cart) {
  const ids = [];
  for (const it of cart) {
    if (it.type === "menu") ids.push(`m|${it.sec}|${it.name}` + (it.option ? `|${it.option}` : ""));
    else if (it.type === "poke") for (const g of POKE_DATA) for (const i of (it.selected[g.key] || [])) ids.push(`p|${g.key}|${i}`);
  }
  return ids;
}
