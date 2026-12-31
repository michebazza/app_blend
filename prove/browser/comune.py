# Strumenti comuni alle prove con il browser (Playwright). Prima va avviato il sito di prova: node strumenti/sito-di-prova.mjs
import asyncio, sys, urllib.parse, urllib.request
from playwright.async_api import async_playwright
B = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8790/"
PIN = "24681357"
esiti = []

def verifica(nome, ok, extra=""):
    esiti.append((nome, bool(ok)))
    print(("  ok    " if ok else "  MALE  ") + nome, extra if not ok or extra else "", flush=True)

def azzera(): urllib.request.urlopen(B + "__reset").read()

async def pagina(b, lingua="it-IT", w=390, h=844, movimento=True, sw="block", errori=None, contesto=None):
    c = contesto or await b.new_context(viewport={"width": w, "height": h}, locale=lingua, timezone_id="Europe/Rome", is_mobile=True, has_touch=True,
                                        service_workers=sw, reduced_motion="no-preference" if movimento else "reduce")
    await c.route("https://api.whatsapp.com/**", lambda r: r.fulfill(status=200, content_type="text/html", body="<title>WhatsApp</title>"))
    pg = await c.new_page()
    if errori is not None: pg.on("pageerror", lambda e: errori.append(str(e)[:200]))
    return pg

async def apri(pg, url=None):
    await pg.goto(url or B)
    for _ in range(100):
        if await pg.evaluate("!!window.blendPronto && !document.getElementById('splash')"): return
        await pg.wait_for_timeout(100)
    raise Exception("il sito non è partito")

async def messaggio(pg, azione):
    async with pg.context.expect_page() as w: await azione()
    wa = await w.value; url = wa.url
    for _ in range(30):
        if "whatsapp" in url: break
        await asyncio.sleep(.1); url = wa.url
    await wa.close(); q = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)
    return q["phone"][0], q["text"][0]

async def aggiungi_te(pg):
    await pg.evaluate("[...document.querySelectorAll('.dish-card')].find(c => c.dataset.key.includes('Tè caldo')).querySelector('.add-btn').click()")

def lancia(main):
    async def corri():
        async with async_playwright() as p:
            b = await p.chromium.launch(); await main(b); await b.close()
        male = [n for n, ok in esiti if not ok]
        print(f"RISULTATO: {len(esiti) - len(male)} su {len(esiti)}", "tutto bene" if not male else "DA GUARDARE: " + "; ".join(male))
        sys.exit(1 if male else 0)
    asyncio.run(corri())
