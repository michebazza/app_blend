# Le cinque lingue: niente testi dimenticati, niente che esce dallo schermo, e al locale arriva sempre lo stesso messaggio in italiano
import json, os, re
from comune import *
DIZ = lambda l: json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), f"../../public/lingue/{l}.json"), encoding="utf8"))
APRI = "k => { const c = [...document.querySelectorAll('.dish-card')].find(x => x.dataset.key === k); (c.querySelector('.edit-btn') || c.querySelector('.add-btn')).click() }"
def dimenticati(mancanti, lingua):                  # testi rimasti in italiano: quelli che contengono una parola che una traduzione ce l'ha
    d = DIZ(lingua); val = set(d.values()); chiavi = [k for k, v in d.items() if len(k) > 3 and v != k and "{" not in k and k not in val]; tutto = " ".join(val)
    return [x for x in mancanti if any(re.search(r"(?<!\w)" + re.escape(k) + r"(?!\w)", x) and k not in tutto for k in chiavi)]
async def ordine(pg, lingua):
    for i in ("Riso venere", "Salmone crudo", "Avocado", "Teriyaki", "Noci", "Olio"): await pg.evaluate("i => document.querySelector(`#ingredientsContainer .ing-chip[data-item=\"${i}\"]`).click()", i)
    await pg.click('[data-cutlery="Nessuna"]'); await pg.click("#addPokeBtn")
    for k, scelte in (("bibite-birre|Acqua", ['[data-choice="Frizzante"]']), ("caffetteria|Cappuccino", ['[data-extra="0:Di soia"]', '[data-extra="2:Nocciola"]']), ("poke-proposte|Manushi", ["#prodBody .ing-chip.keep >> nth=4"])):
        await pg.evaluate(APRI, k); await pg.wait_for_selector("#prodDialog[open]")
        for s in scelte: await pg.click(s)
        await pg.click("#prodConfirm"); await pg.wait_for_selector("#prodDialog", state="hidden")
    await pg.click("#cartBar"); await pg.click('#cartModes [data-mode="domicilio"]'); await pg.fill("#custName", "Anna Prova"); await pg.fill("#custAddress", "Via Prova 1"); await pg.check('input[name=payment][value=contanti]'); await pg.click('#cashPicks [data-cash="100"]')
    await pg.check('input[name=allergy][value=yes]')
    if lingua == "it": await pg.fill("#custAllergies", "Uova, Frutta a guscio · Kiwi")
    else: await pg.click('[data-allergen="Uova"]'); await pg.click('[data-allergen="Frutta a guscio"]'); await pg.fill("#custAllergies", "Kiwi")
    await pg.check("#healthConsent"); await pg.check("#privacyConfirm")
async def main(b):
    msg = {}
    for loc, lingua in (("it-IT", "it"), ("en-GB", "en"), ("fr-FR", "fr"), ("de-AT", "de"), ("es-MX", "es"), ("ja-JP", "en")):
        azzera(); err = []; pg = await pagina(b, lingua=loc, w=360, h=780, movimento=False, errori=err); await pg.add_init_script("window.blendMancanti = new Set()"); await apri(pg)
        verifica(f"{loc}: si apre in {lingua}", await pg.evaluate("document.documentElement.lang") == lingua)
        if loc == "ja-JP": await pg.context.close(); continue
        await ordine(pg, lingua)
        fuori = await pg.evaluate("[...document.querySelectorAll('#cartDialog *')].filter(e => e.offsetParent && !e.closest('.visually-hidden') && (e.getBoundingClientRect().right > innerWidth + 1)).map(e => e.className || e.id).slice(0, 5)"); verifica(f"{lingua}: niente esce dallo schermo a 360 punti", not fuori and await pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), fuori)
        num, t = await messaggio(pg, lambda: pg.click("#submitBtn")); verifica(f"{lingua}: al numero del Blend", num == "393289429747")
        msg[lingua] = re.sub(r"🌍.*\n", "", re.sub(r"📅.*", "", re.sub(r"scontrino/\w+", "", re.sub(r"BL\d{4}-\d{4}-\w+", "", t))))
        await pg.wait_for_selector("#sentDialog[open]"); await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close())")
        for k in await pg.evaluate("[...document.querySelectorAll('.dish-card')].map(c => c.dataset.key)"):          # tutte le finestre dei prodotti
            await pg.evaluate(APRI, k); await pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close())")
        await pg.evaluate("document.querySelector('[data-open-privacy]').click()")
        if lingua != "it": m = dimenticati(await pg.evaluate("[...window.blendMancanti]"), lingua); verifica(f"{lingua}: nessun testo dimenticato", not m, m[:6])
        verifica(f"{lingua}: nessun errore nella pagina", not err, err); await pg.context.close()
    for l in ("en", "fr", "de", "es"): verifica(f"{l}: messaggio identico a quello italiano", msg[l] == msg["it"])
    verifica("il messaggio ha pagamento e resto", "paga con € 100,00, resto €" in msg["it"])
lancia(main)
