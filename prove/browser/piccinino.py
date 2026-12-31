# "Sono al Piccinino": si prova su una copia del sito con un numero finto, perché quella vera resta spenta finché il numero non c'è
import json, os, re, shutil, subprocess, sys, tempfile, time, urllib.request
QUI = os.path.abspath(os.path.join(os.path.dirname(__file__), "../..")); COPIA = tempfile.mkdtemp(prefix="blend-pic-") + "/sito"; PORTA = 8862; NUM = "390000000000"
shutil.copytree(QUI, COPIA, ignore=shutil.ignore_patterns(".git")); f = COPIA + "/sito/app.js"; s = open(f, encoding="utf8").read()
s, n = re.subn(r'piccininoNumber: "\d*"', f'piccininoNumber: "{NUM}"', s); assert n == 1; open(f, "w", encoding="utf8").write(s)
subprocess.run(["node", COPIA + "/strumenti/pubblica.mjs", "--riscrivi"], check=True, stdout=subprocess.DEVNULL)
srv = subprocess.Popen(["node", COPIA + "/strumenti/sito-di-prova.mjs", COPIA, str(PORTA)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1.5)
sys.argv = [sys.argv[0], f"http://127.0.0.1:{PORTA}/"]
from comune import *
async def main(b):
    try:
        err = []; pg = await pagina(b, movimento=False, errori=err); await apri(pg); verifica("quattro modalità", await pg.locator("#builderModes button").count() == 4)
        await pg.click('#builderModes [data-mode="piccinino"]'); await aggiungi_te(pg); await pg.click("#cartBar"); verifica("due euro su tutto l'ordine", "5,00" in await pg.inner_text("#modalTotal"), await pg.inner_text("#modalTotal"))
        await pg.fill("#custName", "Luca Prova"); await pg.check('input[name=allergy][value=yes]'); await pg.fill("#custAllergies", "noci"); await pg.check("#healthConsent"); await pg.fill("#custNotes", "poco sale"); await pg.check("#privacyConfirm")
        await pg.click("#submitBtn"); verifica("senza tavolo non parte", await pg.is_visible("#err-custTable")); await pg.fill("#custTable", "Fuori 3")
        num, m1 = await messaggio(pg, lambda: pg.click("#submitBtn")); verifica("primo messaggio al Blend, con allergie e tavolo", num == "393289429747" and "noci" in m1 and "Fuori 3" in m1 and "AL PICCININO" in m1)
        await pg.wait_for_selector("#picDialog[open]"); await pg.reload(); await pg.wait_for_selector("#picDialog[open]", timeout=9000); verifica("se il telefono chiude il sito, il secondo passo è ancora lì", True)
        num, m2 = await messaggio(pg, lambda: pg.click("#picSend")); cod = lambda t: re.search(r"\*Ordine:\* (\S+)", t).group(1)
        verifica("secondo messaggio al Piccinino, stesso codice e totale", num == NUM and cod(m1) == cod(m2) and "DA INCASSARE: € 5,00" in m2); verifica("al Piccinino mai allergie o note", "noci" not in m2 and "poco sale" not in m2)
        await pg.wait_for_selector("#sentDialog[open]"); await pg.click("#sentYes"); await pg.wait_for_timeout(200); verifica("alla fine non resta niente in memoria", await pg.evaluate("localStorage.getItem('blend-avviso-piccinino-v1')") is None)
        await pg.evaluate("document.querySelector('[data-open-privacy]').click()"); verifica("informativa: secondo messaggio sul telefono al massimo 30 minuti", "30 minuti" in await pg.inner_text("#privacyText"))
        # interruttore di emergenza
        o = {"Origin": B.rstrip("/")}; pas = (await (await pg.request.post(B + "api/gestione", data={"pin": PIN, "ricorda": True, "v": 2}, headers=o)).json()); verifica("interruttore in Gestione", pas["switches"][0]["id"] == "modo|piccinino")
        await pg.request.post(B + "api/gestione", data={"pass": pas["pass"], "on": ["modo|piccinino"]}, headers=o)
        await pg.evaluate("() => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); const t = Date.now; Date.now = () => t() + 40000; document.dispatchEvent(new Event('visibilitychange')); }"); await pg.wait_for_timeout(400)
        verifica("fermato: la scelta sparisce anche a pagina aperta", await pg.locator("#builderModes button").count() == 3 and await pg.get_attribute('#builderModes [data-mode="asporto"]', "aria-pressed") == "true"); verifica("nessun errore nella pagina", not err, err)
    finally: srv.terminate(); shutil.rmtree(os.path.dirname(COPIA), ignore_errors=True)
lancia(main)
