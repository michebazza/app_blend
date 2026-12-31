# Il modulo d'ordine: errori accanto ai campi, stesso codice se si rimanda, esauriti ricontrollati, "Riordina"
import json, re
from comune import *

ERR = "() => [...document.querySelectorAll('#checkoutForm .field-error')].map(p => [p.dataset.for, p.textContent, !!p.offsetParent])"

async def main(b):
    err = []; pg = await pagina(b, errori=err); await apri(pg)
    await aggiungi_te(pg); await pg.click("#cartBar"); await pg.wait_for_timeout(500)
    # 1. errori accanto ai campi
    await pg.click("#submitBtn"); await pg.wait_for_timeout(200)
    e = await pg.evaluate(ERR); chi = [x[0] for x in e]
    verifica("modulo vuoto: ogni campo ha il suo avviso", chi == ["custName", "allergy", "payment", "privacyConfirm"] or sorted(chi) == sorted(["custName", "allergy", "payment", "privacyConfirm"]), chi)
    verifica("gli avvisi si vedono e hanno un testo", all(x[1] and x[2] for x in e))
    pos = await pg.evaluate("""() => { const y = s => document.querySelector(s).getBoundingClientRect(); const p = document.getElementById('err-custName').getBoundingClientRect(), i = y('#custName'); return [p.top - i.bottom, y('#err-allergy').bottom <= y('input[name=allergy]').top + 2] }""")
    verifica("l'avviso del nome sta subito sotto al campo, quello delle allergie sopra alle scelte", 0 <= pos[0] < 16 and pos[1], pos)
    verifica("campo collegato all'avviso per i lettori di schermo", await pg.get_attribute("#custName", "aria-describedby") == "err-custName")
    await pg.fill("#custName", "Mario Rossi"); verifica("scrivendo il nome l'avviso sparisce", "custName" not in [x[0] for x in await pg.evaluate(ERR)] and await pg.get_attribute("#custName", "aria-describedby") is None)
    await pg.check('input[name="allergy"][value="yes"]'); await pg.click('#cartModes [data-mode="domicilio"]'); await pg.check('input[name="payment"][value="contanti"]'); await pg.check('input[name="when"][value="time"]')
    await pg.click("#submitBtn"); await pg.wait_for_timeout(200); chi = [x[0] for x in await pg.evaluate(ERR)]
    verifica("consegna, contanti, allergie, orario: avvisi giusti", sorted(chi) == sorted(["custAddress", "custTime", "cashPicks", "custAllergies", "healthConsent", "privacyConfirm"]), chi)
    await pg.click('#cartModes [data-mode="asporto"]'); await pg.check('input[name="allergy"][value="no"]'); await pg.check('input[name="when"][value="asap"]'); await pg.wait_for_timeout(100)
    chi = [x[0] for x in await pg.evaluate(ERR)]; verifica("gli avvisi dei campi nascosti spariscono", chi == ["privacyConfirm"], chi)
    await pg.check("#privacyConfirm"); verifica("nessun avviso rimasto", await pg.evaluate(ERR) == [])
    # 2. stesso ordine rimandato
    azzera(); corpi = []
    pg.on("request", lambda r: corpi.append(json.loads(r.post_data)) if r.url.endswith("/api/scontrino") and r.method == "POST" else None)
    cod = lambda t: re.search(r"\*Ordine:\* (\S+)", t).group(1)
    _, m1 = await messaggio(pg, lambda: pg.click("#submitBtn")); await pg.wait_for_selector("#sentDialog[open]"); await pg.click("#sentNo"); await pg.wait_for_selector("#cartDialog[open]")
    await pg.click('#cartItemsList .qty-btn[aria-label^="Aggiungi"]'); await pg.wait_for_timeout(100)
    _, m2 = await messaggio(pg, lambda: pg.click("#submitBtn")); await pg.wait_for_selector("#sentDialog[open]")
    verifica("ordine rimandato: stesso codice, contenuto aggiornato", cod(m1) == cod(m2) and "2x Tè caldo" in m2, (cod(m1), cod(m2)))
    verifica("il link dello scontrino è nuovo", m1.split("/scontrino/")[1] != m2.split("/scontrino/")[1])
    verifica("alle statistiche arriva una volta sola", [c.get("ancora") for c in corpi] == [None, True], [c.get("ancora") for c in corpi])
    await pg.click("#sentYes"); await pg.wait_for_timeout(500); verifica("carrello svuotato", await pg.evaluate("document.getElementById('cartBar').hidden"))
    # 3. Riordina
    verifica("compare Riordina", await pg.is_visible(".reorder-btn")); await pg.click(".reorder-btn"); await pg.wait_for_timeout(150)
    verifica("il prodotto vola nel carrello", await pg.locator(".fly-item").count() == 1); await pg.wait_for_timeout(1100)
    verifica("carrello di nuovo pieno, riquadro nascosto", await pg.inner_text("#cartCount") == "2" and not await pg.is_visible(".reorder-btn"))
    await pg.click("#cartBar"); await pg.wait_for_timeout(500); await pg.fill("#custName", "Mario Rossi"); await pg.check('input[name="allergy"][value="no"]'); await pg.check('input[name="payment"][value="carta"]'); await pg.check("#privacyConfirm")
    _, m3 = await messaggio(pg, lambda: pg.click("#submitBtn")); verifica("ordine nuovo: codice nuovo", cod(m3) != cod(m1)); await pg.wait_for_selector("#sentDialog[open]"); await pg.click("#sentNo"); await pg.wait_for_timeout(700)
    # 4. il locale segna un prodotto esaurito mentre il carrello è aperto
    r = await pg.request.post(B + "api/gestione", data={"pin": PIN, "ricorda": True, "v": 2}, headers={"Origin": B.rstrip("/")}); pas = (await r.json())["pass"]
    te = await pg.evaluate("JSON.parse(localStorage.getItem('blend-ordine-v3')).cart.map(x => 'm|' + x.sec + '|' + x.name)[0]")
    await pg.request.post(B + "api/gestione", data={"pass": pas, "on": [te]}, headers={"Origin": B.rstrip("/")})
    await pg.evaluate("""() => { const t = Date.now; Date.now = () => t() + 40000; Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }"""); await pg.wait_for_timeout(500)
    verifica("tornando sulla pagina il carrello avvisa: esaurito", await pg.is_visible("#cartDialog .soldout-note"))
    await pg.click("#submitBtn"); verifica("e l'ordine non parte", "esaurito" in await pg.inner_text("#checkoutError"))
    await pg.request.post(B + "api/gestione", data={"pass": pas, "off": [te]}, headers={"Origin": B.rstrip("/")})
    verifica("nessun errore nella pagina", err == [], err); await pg.context.close()
    # 5. la pagina non si ridisegna se non cambia niente, e le animazioni ripartono
    err = []; pg = await pagina(b, errori=err); await apri(pg)
    await pg.evaluate("() => { window.n = 0; new MutationObserver(m => window.n += m.length).observe(document.getElementById('menuContainer'), { childList: true, subtree: true, attributes: true }); const t = Date.now; Date.now = () => t() + 40000; document.dispatchEvent(new Event('visibilitychange')); }")
    await pg.wait_for_timeout(600); verifica("elenco degli esauriti uguale: il menu non si tocca", await pg.evaluate("window.n") == 0, await pg.evaluate("window.n"))
    await pg.evaluate("document.querySelector('#ingredientsContainer .ing-chip[data-item=\"Riso sushi\"]').click()"); await pg.wait_for_timeout(60)
    verifica("tocco su un ingrediente: contatore e ciotola", await pg.evaluate("document.querySelector('[data-badge=base]').classList.contains('bump') && !!document.querySelector('.bowl-part.rise') && document.getElementById('bowlRow').classList.contains('can-stick')"))
    await pg.evaluate("document.querySelector('.size-card[data-size=Grande]').click()"); await pg.wait_for_timeout(60); verifica("cambio misura: il prezzo pulsa", await pg.evaluate("document.getElementById('pokeLivePrice').classList.contains('pulse') && document.getElementById('pokeLivePrice').textContent === '€ 14,00'"))
    # 6. informativa scritta alla prima apertura; finestra riaperta mentre si chiude
    verifica("informativa non ancora scritta", await pg.evaluate("document.getElementById('privacyText').childElementCount") == 0)
    await pg.evaluate("document.querySelector('[data-open-privacy]').click()"); await pg.wait_for_timeout(400); verifica("informativa completa all'apertura", await pg.evaluate("document.getElementById('privacyText').textContent.length") > 1900 and await pg.locator("#privacyText .todo").count() == 0)
    await pg.click("#privacyDialog .close-btn"); await pg.wait_for_timeout(400)
    # 7. ciotola agganciata: ombra solo quando segue lo scorrimento, e segue l'altezza dell'intestazione
    ST = "() => { const r = document.getElementById('bowlRow'), t = document.getElementById('stickyTop').getBoundingClientRect(); return [r.classList.contains('is-stuck'), Math.round(r.getBoundingClientRect().top - t.bottom)] }"
    giu = lambda: pg.evaluate("() => { const e = document.querySelector('details[data-group=veggy]'); scrollTo({ top: e.getBoundingClientRect().top + scrollY - 300, behavior: 'instant' }) }")
    await giu(); await pg.wait_for_timeout(900); r = await pg.evaluate(ST); verifica("scorrendo la ciotola resta agganciata sotto l'intestazione, con l'ombra", r == [True, 6], r)
    await pg.evaluate("document.getElementById('installAppBtn').hidden = true"); await pg.wait_for_timeout(300); r = await pg.evaluate(ST); verifica("l'intestazione si accorcia: la ciotola la segue", r == [True, 6], r)
    await pg.evaluate("scrollTo({ top: 0, behavior: 'instant' })"); await pg.wait_for_timeout(300); r = await pg.evaluate(ST); verifica("tornando in cima l'ombra sparisce", r[0] is False, r)
    await pg.evaluate("document.querySelector('#ingredientsContainer .ing-chip[data-item=\"Riso sushi\"]').click()"); await giu(); await pg.wait_for_timeout(300); r = await pg.evaluate(ST); verifica("senza base non si aggancia", r[0] is False and r[1] < 0, r)
    await pg.evaluate("document.querySelector('#ingredientsContainer .ing-chip[data-item=\"Riso venere\"]').click()"); await pg.wait_for_timeout(300); r = await pg.evaluate(ST); verifica("scelta la base da qui, si aggancia subito con l'ombra", r == [True, 6], r)
    verifica("nessun errore nella pagina (2)", err == [], err); await pg.context.close()

lancia(main)
