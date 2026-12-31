# La pagina Gestione: due telefoni insieme, rete che manca, schermo spento, periodi delle statistiche
import urllib.request, json
from comune import *
G = B + "gestione.html"
esauriti = lambda: json.loads(urllib.request.urlopen(B + "api/esauriti").read())["ids"]
STATO = "document.getElementById('admStatus').textContent"
def tocca(pg, testo): return pg.click(f".adm-item:has(.adm-name:text-is('{testo}'))")
def premuto(pg, testo): return pg.get_attribute(f".adm-item:has(.adm-name:text-is('{testo}'))", "aria-pressed")

async def entra(b, ricorda=True, errori=None):
    pg = await pagina(b, errori=errori); await pg.goto(G); await pg.fill("#admPin", PIN)
    if not ricorda: await pg.uncheck("#admRemember")
    await pg.click("#admEnter"); await pg.wait_for_selector("#admPanel:not([hidden])"); return pg

async def main(b):
    azzera(); err = []; A = await entra(b, errori=err); C = await entra(b, errori=err)
    nomi = await A.evaluate("[...document.querySelectorAll('.adm-name')].map(x => x.textContent)"); x, y, z = nomi[0], nomi[3], nomi[6]
    await tocca(A, x); await A.wait_for_timeout(900); verifica("primo telefono: salvato", "Salvato" in await A.evaluate(STATO), await A.evaluate(STATO))
    await tocca(C, y); await C.wait_for_timeout(900); verifica("secondo telefono (elenco vecchio): non cancella la modifica del primo", len(esauriti()) == 2, esauriti())
    verifica("e intanto vede anche quella", await premuto(C, x) == "true")
    await A.evaluate("() => { const t = Date.now; Date.now = () => t() + 9000; document.dispatchEvent(new Event('visibilitychange')); }"); await A.wait_for_timeout(500); verifica("il primo si aggiorna quando ci si torna", await premuto(A, y) == "true")
    # tante modifiche di fila, a mano
    for i in range(14): await tocca(A, nomi[10 + i]); await A.wait_for_timeout(560)
    await A.wait_for_timeout(700); verifica("14 prodotti segnati uno alla volta: tutti salvati (prima si fermava a 8 al minuto)", len(esauriti()) == 16 and "Salvato" in await A.evaluate(STATO), (len(esauriti()), await A.evaluate(STATO)))
    # rete che manca
    await A.context.set_offline(True); await tocca(A, z); await A.wait_for_timeout(1000); s = await A.evaluate(STATO)
    verifica("senza rete lo dice e tiene la modifica", "Riprovo da solo" in s and await premuto(A, z) == "true", s)
    await A.context.set_offline(False); await A.wait_for_timeout(9500); verifica("torna la rete: salva da solo", len(esauriti()) == 17 and "Salvato" in await A.evaluate(STATO), await A.evaluate(STATO))
    # schermo spento subito dopo il tocco
    await tocca(A, z); await A.evaluate("() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }"); await A.wait_for_timeout(250)
    verifica("schermo spento subito dopo il tocco: modifica salvata lo stesso", len(esauriti()) == 16, len(esauriti()))
    await A.evaluate("() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }")
    # ricerca, tutto disponibile, uscita con modifiche in sospeso
    await A.fill("#admSearch", "zzz"); verifica("ricerca senza risultati", await A.is_visible(".adm-empty")); await A.fill("#admSearch", "")
    await A.click("#admAll"); await A.click("#admAll"); await A.wait_for_timeout(600); verifica("rimetti tutto disponibile", esauriti() == [], esauriti())
    await tocca(A, x); await A.click("#admOut"); await A.wait_for_selector("#admLogin:not([hidden])"); verifica("Esci subito dopo un tocco: prima salva", len(esauriti()) == 1); verifica("Esci dimentica il tablet", await A.evaluate("localStorage.getItem('blend-gestione-tablet-v1')") is None)
    # senza "ricorda"
    azzera(); D = await entra(b, ricorda=False, errori=err); verifica("senza Ricorda: niente resta sul telefono", await D.evaluate("localStorage.length") == 0 and await D.inner_text("#admOut") == "Esci")
    await tocca(D, x); await D.wait_for_timeout(900); verifica("e si può comunque lavorare", esauriti() == [])
    await D.reload(); await D.wait_for_timeout(500); verifica("riaprendo chiede il PIN", await D.is_visible("#admPin"))
    # statistiche: conta l'ultimo periodo toccato, anche se la risposta di quello prima arriva dopo
    E_ = await entra(b, errori=err)
    async def lenta(r):
        corpo = json.loads(r.request.post_data or "{}")
        if corpo.get("stats") == 7: await asyncio.sleep(1.2)
        risposta = await r.fetch(); d = await risposta.json()
        if "stats" in corpo: d = {**d, "attive": True, "ordini": corpo["stats"], "incasso": 10, "modalita": [], "prodotti": [], "scelte": [], "ore": [], "giornoTop": None}
        await r.fulfill(response=risposta, json=d)
    await E_.route("**/api/gestione", lenta); await E_.click("#tabStats"); await E_.click('[data-days="30"]'); await E_.wait_for_timeout(1900)
    verifica("statistiche: si vede il periodo scelto per ultimo", (await E_.inner_text(".adm-card strong >> nth=0")) == "30", await E_.inner_text(".adm-card strong >> nth=0"))
    # pagina vecchia rimasta su un tablet (manda l'elenco intero)
    r = await E_.request.post(B + "api/gestione", data={"pin": PIN, "ricorda": True}, headers={"Origin": B.rstrip("/")}); d = await r.json(); ids = [i["id"] for i in d["catalog"][0]["items"][:2]]
    r = await E_.request.post(B + "api/gestione", data={"pass": d["pass"], "ids": ids}, headers={"Origin": B.rstrip("/")}); verifica("pagina della versione 1.17: funziona ancora", (await r.json())["ids"] == ids and sorted(esauriti()) == sorted(ids))
    await E_.request.post(B + "api/gestione", data={"pass": d["pass"], "ids": []}, headers={"Origin": B.rstrip("/")})
    verifica("nessun errore nella pagina", err == [], err)

lancia(main)
