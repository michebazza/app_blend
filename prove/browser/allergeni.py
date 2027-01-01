# Allergeni ed esauriti: quello che il cliente legge prima di ordinare.   python3 prove/browser/allergeni.py [indirizzo]
import json
from comune import *
CARTA = "[...document.querySelectorAll('.dish-card')].find(c => c.querySelector('.dish-name').textContent === n)"
async def scheda(pg, n): return await pg.evaluate("(n) => " + CARTA + ".querySelector('.dish-allergens').textContent", n)
async def apri_piatto(pg, n): await pg.evaluate("(n) => (" + CARTA + ".querySelector('.edit-btn') || " + CARTA + ".querySelector('.add-btn')).click()", n); await pg.wait_for_timeout(200)
async def chiudi(pg): await pg.evaluate("document.querySelector('#prodDialog [data-close]').click()"); await pg.wait_for_timeout(150)
async def riga(pg): return await pg.evaluate("document.querySelector('#prodAllergens .dish-allergens').textContent")
async def tocca(pg, sel, testo): await pg.evaluate("([s, t]) => [...document.querySelectorAll('#prodBody ' + s)].find(c => c.firstChild.textContent === t).click()", [sel, testo])
ALTRI = "può contenerne altri: chiedi al personale"

async def main(b):
    err = []; off = {"ids": []}
    azzera(); pg = await pagina(b, movimento=False, errori=err)
    await pg.route("**/api/esauriti", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(off)))
    await apri(pg)
    verifica("elenco completo: nessun rimando", ALTRI not in await scheda(pg, "Manushi") and "Glutine" in await scheda(pg, "Manushi"))
    veg = await scheda(pg, "Veg Pitt")
    verifica("elenco da completare: allergeni evidenti e rimando", all(x in veg for x in ("Glutine", "Uova", "Latte", "Frutta a guscio", ALTRI)), veg)
    await apri_piatto(pg, "Elicous"); prima = await riga(pg)
    await tocca(pg, "details .ing-chip", "Feta"); verifica("aggiungo la feta: compare Latte", "Latte" not in prima and "Latte" in await riga(pg) and ALTRI not in await riga(pg))
    await tocca(pg, "details .ing-chip", "Proteina del giorno"); verifica("aggiungo la proteina del giorno: rimando al personale", ALTRI in await riga(pg))
    await tocca(pg, "details .ing-chip", "Proteina del giorno"); await tocca(pg, "details .ing-chip", "Feta"); verifica("tolte le aggiunte si torna a prima", await riga(pg) == prima)
    await tocca(pg, ".ing-chip.keep", "Uovo"); verifica("tolgo l'uovo: Uova resta (tracce)", "Uova" in await riga(pg)); await chiudi(pg)
    await apri_piatto(pg, "Cappuccino"); verifica("cappuccino: latte, elenco completo", "Latte" in await riga(pg) and ALTRI not in await riga(pg))
    await tocca(pg, "[data-extra]", "Nocciola"); verifica("sciroppo: rimando al personale", ALTRI in await riga(pg))
    await tocca(pg, "[data-extra]", "Di soia"); verifica("latte di soia: Soia al posto di Latte", "Soia" in await riga(pg) and "Latte" not in await riga(pg)); await chiudi(pg)
    await apri_piatto(pg, "Pancake (1 pz)"); await tocca(pg, "[data-choice]", "Nutella"); r = await riga(pg); await tocca(pg, "[data-choice]", "Miele")
    verifica("pancake: nocciole e soia solo con la Nutella", "Frutta a guscio" in r and "Soia" in r and "Frutta a guscio" not in await riga(pg)); await chiudi(pg)
    visti = "[...document.querySelectorAll('.dish-card:not([hidden]) .dish-name')].map(x => x.textContent)"
    await pg.click("[data-filter=glutine]"); v = await pg.evaluate(visti)
    verifica("filtro Senza glutine: niente piatti con l'elenco da completare", "Acqua" in v and not {"Vellutata di patate e porri", "Veg Pitt", "Latte colorati", "Manushi"} & set(v), str(v)); await pg.click("[data-filter=glutine]")
    await pg.click("[data-filter=latte]"); v = await pg.evaluate(visti)
    verifica("filtro Senza latte: niente cornetto vegano e latti colorati", "Acqua" in v and not {"Cornetti e pezzi dolci", "Latte colorati", "Cioccolata"} & set(v), str(v)); await pg.click("[data-filter=latte]")
    tel, t = await messaggio(pg, lambda: pg.evaluate("(n) => " + CARTA + ".querySelector('.al-ask').click()", "Veg Pitt"))
    verifica("tocco sul rimando: domanda pronta per il locale", tel == "393289429747" and "Veg Pitt" in t, t)

    # ingrediente finito: non si può nemmeno aggiungere a un piatto
    await apri_piatto(pg, "Manushi"); await tocca(pg, "details .ing-chip", "Feta"); await pg.evaluate("document.getElementById('prodConfirm').click()"); await pg.wait_for_timeout(200)
    off["ids"] = ["p|protein|Feta"]
    await pg.evaluate("Date.now = (o => () => o() + 120000)(Date.now); document.dispatchEvent(new Event('visibilitychange'))"); await pg.wait_for_timeout(300)
    await pg.evaluate("document.getElementById('cartBar').click()"); await pg.wait_for_timeout(200)
    verifica("nel carrello il piatto con l'aggiunta finita è segnato", await pg.evaluate("!!document.querySelector('#cartItemsList .soldout-note')"))
    await pg.evaluate("document.getElementById('submitBtn').click()"); await pg.wait_for_timeout(200)
    verifica("e l'ordine si ferma", "esaurito" in await pg.evaluate("document.getElementById('checkoutError').textContent")); await pg.evaluate("document.querySelector('#cartDialog [data-close]').click()")
    await apri_piatto(pg, "Elicous"); verifica("ingrediente finito: non si aggiunge più", await pg.evaluate("[...document.querySelectorAll('#prodBody details .ing-chip')].filter(c => c.disabled).map(c => c.firstChild.textContent).join()") == "Feta"); await pg.context.close()

    for ling, testo in (("en-GB", "may contain others: ask the staff"), ("de-DE", "kann weitere enthalten"), ("fr-FR", "peut en contenir d'autres"), ("es-ES", "puede contener otros")):
        pg = await pagina(b, lingua=ling, movimento=False, errori=err); await apri(pg); verifica("rimando tradotto: " + ling, testo in await scheda(pg, "Veg Pitt"), await scheda(pg, "Veg Pitt")); await pg.context.close()
    verifica("nessun errore di pagina", not err, str(err[:3]))
lancia(main)
