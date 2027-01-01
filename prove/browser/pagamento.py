# Pagamento online con la banca finta, su una copia del sito con onlinePayment acceso (la prepara prove/tutte.sh).
#   python3 prove/browser/pagamento.py http://127.0.0.1:8791/
import json
from comune import *
def banca(q=""): return json.loads(urllib.request.urlopen(B + "__banca" + q).read())
FINESTRA = "[...document.querySelectorAll('dialog[open]')].map(d => d.id).join()"
AVVISO = "document.getElementById('checkoutError').hidden ? '' : document.getElementById('checkoutError').textContent"

async def nuova(b, err, **k):
    pg = await pagina(b, errori=err, **k)
    await pg.context.route("https://sandbox.gestpay.net/**", lambda r: r.fulfill(status=200, content_type="text/html", body="<title>Banca</title>"))
    return pg
async def compila(pg):
    await aggiungi_te(pg); await pg.evaluate("document.getElementById('cartBar').click()"); await pg.wait_for_timeout(450)
    await pg.evaluate("document.querySelector('#cartModes [data-mode=domicilio]').click()")
    await pg.fill("#custName", "Mario Rossi"); await pg.fill("#custAddress", "Via Prova 1"); await pg.check("input[name=allergy][value=yes]"); await pg.fill("#custAllergies", "arachidi"); await pg.check("#healthConsent")
    await pg.evaluate("document.querySelector('input[name=payment][value=online]').click()"); await pg.fill("#custEmail", "mario@esempio.it"); await pg.check("#privacyConfirm")
async def alla_banca(pg):
    await pg.click("#submitBtn"); await pg.wait_for_url("https://sandbox.gestpay.net/**", timeout=8000); return list(banca()["created"])[-1]
async def torna(pg, q): await apri(pg, B + q); await pg.wait_for_timeout(900)

async def main(b):
    err = []
    azzera(); pg = await nuova(b, err); await apri(pg); await compila(pg); code = await alla_banca(pg)
    verifica("importo mandato alla banca: con la consegna", banca()["created"][code]["amount"] == "5.50"); banca("?paga=" + code); await torna(pg, "?pagato=" + code)
    verifica("pagato: ultimo passo su WhatsApp", await pg.evaluate(FINESTRA) == "paidDialog" and "pagato" not in pg.url)
    _, t = await messaggio(pg, lambda: pg.evaluate("() => { const t = document.getElementById('paidSend'); t.click(); t.click(); }"))
    verifica("messaggio: pagato, allergie, scontrino", all(x in t for x in ("PAGATO ONLINE € 5,50", "arachidi", "/scontrino/"))); await pg.wait_for_timeout(700)
    await pg.evaluate("document.getElementById('sentYes').click()"); await pg.wait_for_timeout(400)
    verifica("inviato: niente resta in sospeso sul telefono", await pg.evaluate("localStorage.getItem('blend-pagamento-v2') === null && document.getElementById('cartBar').hidden")); await pg.context.close()

    azzera(); pg = await nuova(b, err); await apri(pg); await compila(pg); code = await alla_banca(pg); await torna(pg, "?annullato=" + code)
    verifica("annullato: carrello riaperto con il motivo", await pg.evaluate(FINESTRA) == "cartDialog" and "annullato" in await pg.evaluate(AVVISO))
    campi = await pg.evaluate("['custName','custAddress','custAllergies','custEmail'].map(i => document.getElementById(i).value).join()")
    verifica("annullato: dati già scritti al loro posto, consensi da ridare", campi == "Mario Rossi,Via Prova 1,arachidi,mario@esempio.it" and not await pg.evaluate("document.getElementById('healthConsent').checked || document.getElementById('privacyConfirm').checked"), campi)
    await pg.check("#healthConsent"); await pg.check("#privacyConfirm"); code2 = await alla_banca(pg); verifica("e si può ripagare, con un codice nuovo", code2 != code)
    await torna(pg, "?pagato=" + code2); verifica("tornato senza aver pagato: lo dice", "non risulta completato" in await pg.evaluate(AVVISO)); await pg.context.close()

    azzera(); pg = await nuova(b, err); await apri(pg); await compila(pg); code = await alla_banca(pg); banca("?paga=" + code)
    c = pg.context; await pg.close(); pg = await nuova(b, err, contesto=c); await apri(pg); await pg.wait_for_timeout(900)
    verifica("pagato ma pagina della banca chiusa: riaprendo il sito lo riconosce", await pg.evaluate(FINESTRA) == "paidDialog"); await c.close()

    azzera(); pg = await nuova(b, err); await apri(pg); await compila(pg)
    await pg.evaluate("() => { const t = document.getElementById('submitBtn'); t.disabled = true; window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); }"); await pg.wait_for_timeout(200)
    verifica("indietro dalla banca: il tasto torna a funzionare", not await pg.evaluate("document.getElementById('submitBtn').disabled"))
    await pg.route("**/api/crea-pagamento", lambda r: r.abort()); await pg.click("#submitBtn"); await pg.wait_for_timeout(400)
    verifica("senza rete: avviso in italiano", "connessione" in await pg.evaluate(AVVISO), await pg.evaluate(AVVISO)); await pg.context.close()

    for ling, atteso in (("it-IT", "1"), ("de-DE", "2")):
        azzera(); pg = await nuova(b, err, lingua=ling); await apri(pg); await compila(pg); await alla_banca(pg); verifica(f"pagina della banca per {ling}", banca()["last"]["languageId"] == atteso); await pg.context.close()
    verifica("nessun errore di pagina", not err, str(err[:3]))
lancia(main)
