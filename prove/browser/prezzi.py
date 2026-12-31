# Il totale che vede il cliente deve essere sempre quello che ricalcola il server: tanti carrelli a caso
import json, os, subprocess
from comune import *
CARR = json.loads(subprocess.run(["node", os.path.join(os.path.dirname(os.path.abspath(__file__)), "../carrelli-a-caso.mjs"), "80"], capture_output=True, text=True, check=True).stdout)
async def main(b):
    err = []; pg = await pagina(b, movimento=False, errori=err); await apri(pg); male = []
    for i, c in enumerate(CARR):
        await pg.evaluate("c => { sessionStorage.setItem('blend-splash-visto', '1'); localStorage.setItem('blend-ordine-v3', JSON.stringify({ savedAt: Date.now(), mode: c.mode, cart: c.cart })); }", c)
        await pg.reload(wait_until="domcontentloaded"); await pg.wait_for_selector("#cartBar:not([hidden])")
        visto = await pg.inner_text("#cartBarTotal"); vero = "€ " + f"{c['totale']:.2f}".replace(".", ",")
        if vero not in visto: male.append((i, c["mode"], visto, vero))
    verifica(f"{len(CARR)} carrelli a caso: totale del cliente = totale del server", not male, male[:4]); verifica("nessun errore nella pagina", not err, err)
lancia(main)
