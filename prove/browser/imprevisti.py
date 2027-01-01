# Cose che capitano davvero: doppio tocco, rete che manca, sito aperto due volte, telefono con i siti scuriti, tastiera,
# testo ingrandito al massimo, memoria del telefono bloccata.   python3 prove/browser/imprevisti.py [indirizzo]
import io, json, urllib.error
from PIL import Image
from comune import *

async def compila(pg, nome="Mario Rossi"):
    await aggiungi_te(pg); await pg.evaluate("document.getElementById('cartBar').click()"); await pg.wait_for_timeout(450)
    await pg.fill("#custName", nome); await pg.check("input[name=allergy][value=no]")
    await pg.evaluate("document.querySelector('input[name=payment][value=carta]').click()"); await pg.check("#privacyConfirm")

def scontrino(link):
    try: return urllib.request.urlopen(B + "scontrino/" + link.split("/scontrino/")[1]).status
    except urllib.error.HTTPError as e: return e.code

async def main(b):
    err = []
    # doppio tocco su "Invia"
    azzera(); pg = await pagina(b, errori=err); await apri(pg); await compila(pg)
    aperte, spediti = [], []
    pg.context.on("page", lambda p: aperte.append(p)); pg.on("request", lambda r: spediti.append(r) if r.url.endswith("/api/scontrino") else None)
    await pg.evaluate("() => { const t = document.getElementById('submitBtn'); t.click(); t.click(); setTimeout(() => t.click(), 120); }"); await pg.wait_for_timeout(1200)
    verifica("doppio tocco: WhatsApp si apre una volta sola", len(aperte) == 1 and len(spediti) == 1, f"{len(aperte)} aperture, {len(spediti)} scontrini")
    await pg.evaluate("document.getElementById('sentNo').click()"); await pg.wait_for_timeout(700)
    _, t = await messaggio(pg, lambda: pg.evaluate("document.getElementById('submitBtn').click()"))
    verifica("dopo \"No, torna al carrello\" si può rimandare", "TOTALE" in t); await pg.context.close()

    # rete che manca proprio quando si invia: lo scontrino arriva dopo
    azzera(); pg = await pagina(b, errori=err); await apri(pg); await compila(pg)
    await pg.route("**/api/scontrino", lambda r: r.abort())
    _, t = await messaggio(pg, lambda: pg.evaluate("document.getElementById('submitBtn').click()")); link = t.strip().split("\n")[-1]
    verifica("senza rete: lo scontrino non è arrivato", scontrino(link) == 404)
    await pg.unroute("**/api/scontrino"); await pg.evaluate("window.dispatchEvent(new Event('online'))"); await pg.wait_for_timeout(2500)
    verifica("tornata la rete: lo scontrino arriva da solo", scontrino(link) == 200)
    n = []; pg.on("request", lambda r: n.append(1) if r.url.endswith("/api/scontrino") else None)
    await pg.evaluate("window.dispatchEvent(new Event('online')); document.dispatchEvent(new Event('visibilitychange'))"); await pg.wait_for_timeout(2500)
    verifica("una volta arrivato non si rimanda più", not n); await pg.context.close()

    # tanti clienti insieme sul Wi-Fi del locale: il server dice "troppe richieste" e lo scontrino si rimanda da solo
    azzera(); pg = await pagina(b, errori=err); await apri(pg); await compila(pg); risposte = []
    async def affollato(r):
        risposte.append(1)
        if len(risposte) == 1: await r.fulfill(status=429, content_type="application/json", body="{}")
        else: await r.continue_()
    await pg.route("**/api/scontrino", affollato)
    _, t = await messaggio(pg, lambda: pg.evaluate("document.getElementById('submitBtn').click()")); await pg.wait_for_timeout(2600)
    verifica("troppe richieste insieme: si riprova e lo scontrino arriva", len(risposte) == 2 and scontrino(t.strip().split("\n")[-1]) == 200); await pg.context.close()

    # sito aperto due volte (QR inquadrato di nuovo)
    azzera(); a = await pagina(b, errori=err); await apri(a); await aggiungi_te(a)
    c = await pagina(b, errori=err, contesto=a.context); await apri(c)
    verifica("seconda pagina: ritrova il carrello", await c.evaluate("document.getElementById('cartCount').textContent") == "1")
    await aggiungi_te(c); torna = "document.dispatchEvent(new Event('visibilitychange'))"
    await a.evaluate(torna); verifica("tornando sulla prima: carrello aggiornato", await a.evaluate("document.getElementById('cartCount').textContent") == "2")
    await c.evaluate("document.getElementById('sentYes').click()"); await a.evaluate(torna)
    verifica("ordine inviato dall'altra pagina: qui il carrello si svuota", await a.evaluate("document.getElementById('cartBar').hidden")); await a.context.close()

    # avviso con una finestra aperta: davanti, non dietro
    azzera(); pg = await pagina(b, errori=err); off = {"ids": []}
    await pg.route("**/api/esauriti", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(off)))
    await apri(pg); await aggiungi_te(pg)
    await pg.evaluate("[...document.querySelectorAll('#ingredientsContainer .ing-chip')].find(c => c.dataset.item === 'Salmone crudo').click(); document.getElementById('cartBar').click()"); await pg.wait_for_timeout(500)
    off["ids"] = ["p|protein|Salmone crudo"]
    await pg.evaluate("Date.now = (o => () => o() + 120000)(Date.now); document.dispatchEvent(new Event('visibilitychange'))"); await pg.wait_for_timeout(500)
    verifica("avviso dentro la finestra aperta", await pg.evaluate("document.getElementById('toast').parentNode.id + document.getElementById('toast').classList.contains('show')") == "cartDialogtrue")
    await pg.evaluate("document.querySelector('#cartDialog [data-close]').click()"); await pg.wait_for_timeout(500)
    verifica("chiusa la finestra, l'avviso torna nella pagina", await pg.evaluate("document.getElementById('toast').parentNode === document.body")); await pg.context.close()

    # numerino del carrello: si deve vedere (era bianco su bianco)
    pg = await pagina(b, movimento=False, errori=err); await apri(pg); await aggiungi_te(pg); await pg.wait_for_timeout(300)
    im = Image.open(io.BytesIO(await pg.locator("#cartCount").screenshot())).convert("RGB"); w, h = im.size
    verifica("numerino del carrello leggibile", sum(1 for x in range(w // 3, 2 * w // 3) for y in range(h // 4, 3 * h // 4) if sum(im.getpixel((x, y))) < 500) > 8)
    # tastiera: dopo "+" si resta su "+"
    await pg.evaluate("document.getElementById('cartBar').click()"); await pg.wait_for_timeout(200)
    await pg.evaluate("document.querySelectorAll('#cartItemsList .qty-btn')[1].focus()"); await pg.keyboard.press("Enter"); await pg.keyboard.press("Enter")
    verifica("tastiera: Invio due volte su + aggiunge due pezzi", await pg.evaluate("document.querySelector('#cartItemsList output').textContent") == "3"); await pg.context.close()

    # telefono con "Scurisci i siti": il sito tiene i suoi colori
    c = await b.new_context(viewport={"width": 390, "height": 844}, locale="it-IT", is_mobile=True, color_scheme="dark", service_workers="block", reduced_motion="reduce"); pg = await c.new_page()
    cdp = await c.new_cdp_session(pg); await cdp.send("Emulation.setAutoDarkModeOverride", {"enabled": True}); await apri(pg)
    im = Image.open(io.BytesIO(await pg.screenshot())).convert("L"); media = sum(im.resize((40, 40)).getdata()) / 1600
    verifica("colori del sito anche con \"Scurisci i siti\"", media > 200, f"luminosità {media:.0f} su 255"); await c.close()

    # testo del telefono ingrandito al massimo (schermo largo la metà)
    for ling in ("it-IT", "de-DE"):
        pg = await pagina(b, lingua=ling, w=195, h=422, movimento=False, errori=err); await apri(pg); await aggiungi_te(pg); await pg.wait_for_timeout(200)
        verifica(f"testo al 200%, {ling[:2]}: la barra del carrello resta nello schermo", await pg.evaluate("[...document.querySelectorAll('#cartBar *')].every(e => e.getBoundingClientRect().right <= innerWidth)")); await pg.context.close()

    # memoria del telefono bloccata: si ordina lo stesso
    azzera(); pg = await pagina(b, errori=err)
    await pg.add_init_script("for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { get() { throw new DOMException('negato', 'SecurityError'); } });")
    await apri(pg); await compila(pg); _, t = await messaggio(pg, lambda: pg.evaluate("document.getElementById('submitBtn').click()"))
    verifica("memoria del telefono bloccata: l'ordine parte", "TOTALE" in t); await pg.context.close()
    verifica("nessun errore di pagina", not err, str(err[:3]))
lancia(main)
