// Calcolo del prezzo LATO SERVER: il totale da pagare non arriva mai dal telefono
// del cliente, viene ricalcolato qui dal listino. Stessa logica della pagina (app.js).
import { FEES, POKE_SIZES, POKE_DATA, MENU_SECTIONS } from "./listino.mjs";
import { has } from "./sicurezza.mjs";

export const round2 = (n) => Math.round(n * 100) / 100;
const MAX_QTY = 50;
export const MAX_TOTAL_QTY = 100;     // pezzi in tutto per ordine (lo stesso limite della pagina), quindi anche righe
const MAX_TOTAL_EUR = 1500;    // oltre questa cifra l'ordine va fatto per telefono
export const MODES = { asporto: "Lo porto via", tavolo: "Lo mangio qui", domicilio: "A domicilio", piccinino: "Al Piccinino" };
const CUTLERY = ["Posate", "Bacchette", "Nessuna"];
const POKE_PRINT_ORDER = ["base", "veggy", "protein", "condimento", "salsa", "topping"];   // come nel messaggio WhatsApp

const MENU_INDEX = new Map();
MENU_SECTIONS.forEach(sec => sec.items.forEach(item => MENU_INDEX.set(sec.id + "|" + item.name, item)));
const findSection = (id) => MENU_SECTIONS.find(s => s.id === id);

const capitalize = (t) => t.charAt(0).toUpperCase() + t.slice(1);
function dishIngredients(item) {
  if (Array.isArray(item.ing)) return item.ing;
  if (!item.desc || !item.desc.includes(",")) return null;
  return item.desc.replace(/\.\s*$/, "").split(/,\s*/).map(x => capitalize(x.trim())).filter(Boolean);
}
const optionOf = (item, name) => (item.options || []).find(o => o.name === name) || null;
const choiceSpec = (item, opt) => (opt && opt.choose) || item.choose || null;
const extrasSpec = (item, opt) => (opt && opt.extras) || item.extras || null;
function ingredientsOf(sec, item, opt) {
  if (!sec || !sec.removable) return null;
  if (opt) return dishIngredients(opt);
  return item.options ? null : dishIngredients(item);
}

const ADDITION_COST = new Map();
POKE_DATA.filter(g => g.key !== "base").forEach(g => g.items.forEach(i =>
  ADDITION_COST.set(i, round2(g.extraCost + ((g.premium && g.premium[i]) || 0)))));

function pokePrice(size, selected) {
  const limits = POKE_SIZES[size];
  let total = limits.price;
  for (const g of POKE_DATA) {
    const chosen = selected[g.key] || [];
    const premium = g.premium ? chosen.filter(i => g.premium[i] != null) : [];
    const counted = FEES.premiumCountsInLimit ? chosen.length : chosen.length - premium.length;
    const extra = g.unlimited ? 0 : Math.max(0, counted - limits[g.key]);
    total += extra * g.extraCost;
    premium.forEach(i => { total += g.premium[i]; });
  }
  return round2(total);
}

const bad = (msg) => { const e = new Error(msg); e.expose = true; return e; };
const CHANGED = "Il menu è stato aggiornato: ricarica la pagina e rifai l'ordine.";
const uniqStrings = (arr) => Array.isArray(arr) && arr.every(x => typeof x === "string") && new Set(arr).size === arr.length;

// Restituisce le righe da far pagare e il totale. Lancia un errore se qualcosa non torna.
export function priceOrder(body) {
  if (!body || typeof body !== "object") throw bad("Richiesta non valida.");
  const mode = body.mode;
  if (!has(MODES, mode)) throw bad("Modalità d'ordine non valida.");
  const cart = body.cart;
  if (!Array.isArray(cart) || cart.length === 0) throw bad("Il carrello è vuoto.");
  if (cart.length > MAX_TOTAL_QTY) throw bad("Troppi prodotti in un solo ordine.");

  const lines = [];
  let subtotal = 0;
  let pokeQty = 0;
  let totalQty = 0;

  for (const it of cart) {
    if (!it || typeof it !== "object" || !Number.isInteger(it.qty) || it.qty < 1 || it.qty > MAX_QTY) throw bad("Quantità non valida.");
    totalQty += it.qty;
    if (totalQty > MAX_TOTAL_QTY) throw bad(`Massimo ${MAX_TOTAL_QTY} pezzi per ordine online: per ordini più grandi chiama il locale.`);

    if (it.type === "poke") {
      if (!has(POKE_SIZES, it.size) || !CUTLERY.includes(it.cutlery) || !it.selected || typeof it.selected !== "object" || Array.isArray(it.selected)) throw bad(CHANGED);
      const selected = {};
      for (const g of POKE_DATA) {
        const arr = it.selected[g.key] || [];
        if (!uniqStrings(arr) || !arr.every(x => g.items.includes(x))) throw bad(CHANGED);
        selected[g.key] = arr;
      }
      if (!selected.base.length) throw bad("Ogni poké deve avere almeno una base.");
      const unit = pokePrice(it.size, selected);
      const desc = [ "Posate: " + it.cutlery ]
        .concat(POKE_DATA.filter(g => selected[g.key].length).map(g => g.waLabel + ": " + selected[g.key].join(", ")));
      lines.push({ name: `Poké personalizzata (${it.size})`, description: desc.join(" · "), unit, qty: it.qty,
        rows: [{ label: "Posate", value: it.cutlery }],
        groups: POKE_PRINT_ORDER.map(key => POKE_DATA.find(g => g.key === key))
          .filter(g => g && selected[g.key].length).map(g => ({ head: g.waLabel.toUpperCase(), items: selected[g.key] })) });
      subtotal += unit * it.qty;
      pokeQty += it.qty;
      continue;
    }

    if (it.type !== "menu" || typeof it.sec !== "string" || typeof it.name !== "string") throw bad(CHANGED);
    const sec = findSection(it.sec);
    const item = MENU_INDEX.get(it.sec + "|" + it.name);
    if (!sec || !item) throw bad(CHANGED);
    const option = typeof it.option === "string" ? it.option : "";
    const opt = optionOf(item, option);
    if (item.options ? !opt : option !== "") throw bad(CHANGED);
    const spec = choiceSpec(item, opt);
    const choice = typeof it.choice === "string" ? it.choice : "";
    if (spec ? !spec.values.includes(choice) : choice !== "") throw bad(CHANGED);
    const ings = ingredientsOf(sec, item, opt) || [];
    const removed = it.removed || [];
    const added = it.added || [];
    if (!uniqStrings(removed) || !removed.every(x => ings.includes(x))) throw bad(CHANGED);
    if (!uniqStrings(added) || (added.length && !sec.customAdd) || !added.every(x => ADDITION_COST.has(x))) throw bad(CHANGED);
    // Scelte combinabili: una per gruppo, solo tra quelle del listino
    const xs = extrasSpec(item, opt);
    const extras = it.extras === undefined ? (xs ? xs.map(g => g.values[0].name) : []) : it.extras;
    if (!Array.isArray(extras) || extras.length !== (xs ? xs.length : 0)) throw bad(CHANGED);
    const chosen = xs ? xs.map((g, i) => (typeof extras[i] === "string" ? g.values.find(v => v.name === extras[i]) : null)) : [];
    if (chosen.some(v => !v)) throw bad(CHANGED);

    const unit = round2((opt ? opt.price : item.price) + added.reduce((s, a) => s + ADDITION_COST.get(a), 0)
      + chosen.reduce((s, v) => s + v.add, 0));
    const rows = [];          // dettagli per lo scontrino da stampare
    if (choice) rows.push({ label: spec.label, value: choice });
    chosen.forEach((v, i) => { if (v !== xs[i].values[0]) rows.push({ label: xs[i].label, value: v.name }); });
    if (removed.length) rows.push({ label: "Senza", value: removed.join(", ") });
    if (added.length) rows.push({ label: "Aggiunte", value: added.join(", ") });
    lines.push({ name: opt ? `${item.name} · ${opt.name}` : item.name, description: rows.map(r => r.label + ": " + r.value).join(" · "), unit, qty: it.qty, rows });
    subtotal += unit * it.qty;
  }

  subtotal = round2(subtotal);
  if (mode === "tavolo" && pokeQty > 0) {
    lines.push({ name: "Consumo al tavolo", description: `${pokeQty} poké`, unit: FEES.eatInFeePerPoke, qty: pokeQty, fee: true });
  }
  if (mode === "domicilio") {
    if (FEES.deliveryMinOrder > 0 && subtotal < FEES.deliveryMinOrder) throw bad("Non è stato raggiunto l'ordine minimo per la consegna.");
    lines.push({ name: "Consegna a domicilio", description: "", unit: FEES.deliveryFee, qty: 1, fee: true });
  }
  if (mode === "piccinino") lines.push({ name: "Servizio al Piccinino", description: "", unit: FEES.piccininoFee, qty: 1, fee: true });
  const total = round2(lines.reduce((s, l) => s + l.unit * l.qty, 0));
  if (!Number.isFinite(total) || total <= 0) throw bad(CHANGED);
  if (total > MAX_TOTAL_EUR) throw bad("Ordine troppo grande per il pagamento online: chiama il locale.");
  return { lines, subtotal, total, mode: MODES[mode] };
}
