// Elenco di ciò che il locale può segnare come "esaurito": prodotti del menu (o singole varianti)
// e ingredienti delle poké. Codici uguali a quelli usati dalla pagina (app.js).
import { FEES, POKE_DATA, MENU_SECTIONS } from "./listino.mjs";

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
// Scelte combinabili delle bevande (latte di soia, sciroppi...): la prima di ogni gruppo è la base e non si esaurisce
const extraGroup = { title: "☕ Latte e sciroppi", items: [] };
const seenExtra = new Set();
const extrasSpec = (item, opt) => (opt && opt.extras) || item.extras || null;
for (const sec of MENU_SECTIONS) for (const item of sec.items) for (const opt of (item.options || [null])) {
  for (const g of (extrasSpec(item, opt) || [])) for (const v of g.values.slice(1)) {
    const id = `x|${g.label}|${v.name}`;
    if (!seenExtra.has(id)) { seenExtra.add(id); extraGroup.items.push({ id, label: `${g.label} · ${v.name}` }); }
  }
}
if (extraGroup.items.length) CATALOG.push(extraGroup);
// Servizi che il locale può fermare al volo dalla pagina Gestione (stesso archivio degli esauriti)
export const SWITCHES = FEES.piccininoActive ? [{ id: "modo|piccinino", label: "📍 Ordini dal Piccinino" }] : [];
export const CATALOG_IDS = new Map(CATALOG.flatMap(g => g.items).concat(SWITCHES).map(x => [x.id, x.label]));

// Codici di ciò che c'è in un carrello già controllato da priceOrder
export function cartIds(cart) {
  const ids = [];
  for (const it of cart) {
    if (it.type === "menu") {
      ids.push(`m|${it.sec}|${it.name}` + (it.option ? `|${it.option}` : ""));
      const sec = MENU_SECTIONS.find(s => s.id === it.sec);
      const item = sec && sec.items.find(x => x.name === it.name);
      const opt = item && (item.options || []).find(o => o.name === it.option);
      const spec = item ? extrasSpec(item, opt) : null;
      if (spec && Array.isArray(it.extras)) it.extras.forEach((n, i) => { if (spec[i] && n !== spec[i].values[0].name) ids.push(`x|${spec[i].label}|${n}`); });
      // ingredienti delle poké aggiunti al piatto
      if (Array.isArray(it.added)) for (const n of it.added) for (const g of POKE_DATA) if (g.key !== "base" && g.items.includes(n)) ids.push(`p|${g.key}|${n}`);
    }
    else if (it.type === "poke") for (const g of POKE_DATA) for (const i of (it.selected[g.key] || [])) ids.push(`p|${g.key}|${i}`);
  }
  return ids;
}
