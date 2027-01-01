# Aggiornamenti e copie salvate: chi ha una versione vecchia sul telefono deve sempre riuscire ad aprire e ordinare.
# Usa le versioni vere prese da git. Non serve il sito di prova già avviato: se lo avvia da sé.
#   python3 prove/browser/aggiornamenti.py
import asyncio, glob, json, os, re, shutil, subprocess, sys, tempfile, time
from playwright.async_api import async_playwright
QUI = os.path.abspath(os.path.join(os.path.dirname(__file__), "../..")); TMP = tempfile.mkdtemp(prefix="blend-"); LIVE = TMP + "/live"
PORT = 8861; B = f"http://127.0.0.1:{PORT}/"; srv = [None]; bad = []
V = re.search(r'APP_VERSION = "([\d.]+)"', open(QUI + "/sito/app.js", encoding="utf8").read()).group(1)
# Da quali versioni si aggiorna: quelle di prima dei file con il numero di versione, e le ultime quattro consegnate
VECCHIE = ["1.14.3", "1.15", "1.16", "1.16.1"]
consegnate = re.findall(r"^Versione (\d+(?:\.\d+)+):", subprocess.run(["git", "log", "--format=%s"], cwd=QUI, capture_output=True, text=True).stdout, re.M)
VECCHIE += [v for v in reversed([v for v in consegnate if v != V][:4]) if v not in VECCHIE]
for v in VECCHIE:
    h = subprocess.run(["git", "log", "--format=%H", f"--grep=^Versione {v}:", "-1"], cwd=QUI, capture_output=True, text=True).stdout.strip()
    if not h: raise SystemExit("commit non trovato: " + v)
    os.makedirs(f"{TMP}/{v}"); subprocess.run(f"git archive {h} | tar -x -C {TMP}/{v}", shell=True, cwd=QUI, check=True)
def giu():
    if srv[0]: srv[0].terminate(); srv[0].wait(); srv[0] = None
async def online(src, mod=None):
    giu(); shutil.rmtree(LIVE, ignore_errors=True); shutil.copytree(src, LIVE, ignore=shutil.ignore_patterns(".git"))
    if mod: mod(LIVE)
    srv[0] = subprocess.Popen(["node", QUI + "/strumenti/sito-di-prova.mjs", LIVE, str(PORT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); await asyncio.sleep(1.2)
def dopo(d):                                             # la versione successiva, creata con lo stesso programma
    f = d + "/sito/app.js"; s = open(f, encoding="utf8").read(); open(f, "w", encoding="utf8").write(s.replace(f'APP_VERSION = "{V}"', 'APP_VERSION = "9.9"'))
    f = d + "/VERSIONI.md"; s = open(f, encoding="utf8").read(); open(f, "w", encoding="utf8").write(s + "\n## 9.9 – prova\n")
    subprocess.run(["node", d + "/strumenti/pubblica.mjs"], check=True, stdout=subprocess.DEVNULL)
ST = """() => ({ v: ((document.querySelector('.footer-version') || {}).textContent || '—').replace(/^\\D+/, ''), splash: !!document.getElementById('splash'), piatti: document.querySelectorAll('.dish-card').length, avviso: !!document.getElementById('guasto') && !document.getElementById('guasto').hidden, t: document.querySelector('#addPokeBtn') ? document.querySelector('#addPokeBtn').textContent : '' })"""
async def apri(c, wait=9, chiudi=True, url=B, stay=1200):
    pg = await c.new_page(); t = time.time(); nav = [0]; pg.on("framenavigated", lambda f: nav.__setitem__(0, nav[0] + 1)); st = {}
    try: await pg.goto(url, wait_until="commit", timeout=6000)
    except Exception as e: st = {"errore": str(e)[:60]}
    while time.time() - t < wait:
        await asyncio.sleep(.2)
        try: st = await asyncio.wait_for(pg.evaluate(ST), 1.5)
        except Exception: continue
        if (st["piatti"] and not st["splash"]) or st["avviso"]: break
    ok = False
    if st.get("piatti") and not st.get("splash"):
        try: await pg.click(".dish-card .add-btn", timeout=1500); await asyncio.sleep(.3); ok = await pg.evaluate("!document.getElementById('cartBar').hidden")
        except Exception: ok = False
    s = round(time.time() - t, 1); await asyncio.sleep(stay / 1000)
    r = {"v": st.get("v"), "ordina": ok, "s": s, "caricamenti": nav[0], "avviso": bool(st.get("avviso")), "testo": st.get("t", "")}
    if chiudi: await pg.close(); return r
    return r, pg
def rep(nome, r, vuole=None):
    ok = r["ordina"] and not r["avviso"] and (vuole is None or r["v"] == vuole)
    print(("  ok    " if ok else "  MALE  ") + nome, r["v"], "ordina: " + ("sì" if r["ordina"] else "NO"), f"{r['s']}s", f"caricamenti {r['caricamenti']}", "AVVISO" if r["avviso"] else "", flush=True)
    if not ok: bad.append(nome)
def dire(nome, ok, extra=""):
    print(("  ok    " if ok else "  MALE  ") + nome, extra, flush=True)
    if not ok: bad.append(nome)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); K = dict(viewport={"width": 390, "height": 844}, locale="it-IT")
        print("1) da ogni versione vecchia a questa")
        for sw in ("allow", "block"):
            come = "con la copia salvata" if sw == "allow" else "senza (iPhone a freddo)"
            for v in VECCHIE:
                c = await b.new_context(service_workers=sw, **K); await online(f"{TMP}/{v}"); await apri(c, stay=1800); await apri(c, stay=600); await online(QUI)
                rep(f"{v} → {V}, {come}, prima apertura", await apri(c, stay=2500)); rep("      seconda", await apri(c), V); await c.close()
        print("2) copie già mescolate sul telefono (il guasto del 27 dicembre)")
        for html in ("1.14.3", "1.15"):
            for app in ("1.15", "1.16", "1.16.1"):
                if html == app: continue
                await online(f"{TMP}/1.16.1"); c = await b.new_context(**K); pg = (await apri(c, chiudi=False))[1]; await pg.wait_for_timeout(1000)
                await pg.evaluate("""async ([h, a]) => { for (const k of await caches.keys()) { const c = await caches.open(k); const H = (await c.match('./')).headers; for (const u of ['./', 'index.html']) await c.put(u, new Response(h, { headers: H })); await c.put('app.js', new Response(a, { headers: { 'Content-Type': 'text/javascript; charset=utf-8' } })); } }""",
                    [open(f"{TMP}/{html}/public/index.html", encoding="utf8").read(), open(f"{TMP}/{app}/public/app.js", encoding="utf8").read()]); await pg.close()
                await online(QUI); rep(f"pagina {html} + codice {app}: prima apertura", await apri(c, stay=2000)); rep("      seconda", await apri(c), V); await c.close()
        print("3) guasti")
        c = await b.new_context(**K); await online(QUI); rep("prima visita", await apri(c, stay=2500), V); giu(); rep("senza rete, dalla copia salvata", await apri(c), V); await c.close()
        for nome, mod in (("codice introvabile", lambda d: [os.remove(x) for x in glob.glob(d + "/public/app-*.js")]),
                          ("codice che si interrompe", lambda d: [open(x, "w").write('throw new Error("prova")') for x in glob.glob(d + f"/public/app-{V}.js")]),
                          ("browser troppo vecchio per il codice", lambda d: [open(x, "w").write('const a = ;') for x in glob.glob(d + f"/public/app-{V}.js")])):
            c = await b.new_context(service_workers="block", **K); await online(QUI, mod); r = await apri(c, wait=24); dire(nome + ": compare presto l'avviso con WhatsApp", r["avviso"] and r["s"] < 5, f"{r['s']}s"); await c.close()
        print("4) versione successiva, in italiano e in inglese")
        for sw in ("allow", "block"):
            for lingua in ("it-IT", "en-GB"):
                c = await b.new_context(service_workers=sw, **{**K, "locale": lingua}); await online(QUI); rep(f"[{sw} {lingua}] {V}", await apri(c, stay=2500), V); await apri(c, stay=800); await online(QUI, dopo)
                for i in (1, 2, 3):
                    r = await apri(c, stay=2500); rep(f"[{sw} {lingua}] esce la 9.9, apertura {i}", r, None if i == 1 else "9.9")
                    if lingua == "en-GB": dire("      testi in inglese", "cart" in r["testo"].lower(), r["testo"])
                if sw == "allow" and lingua == "en-GB":
                    pg = await c.new_page(); await pg.goto(B); await pg.wait_for_timeout(1500); chiavi = await pg.evaluate("(async () => { const o = {}; for (const k of await caches.keys()) o[k] = (await (await caches.open(k)).keys()).map(r => new URL(r.url).pathname); return o })()")
                    dire("      una sola copia, con i testi della lingua usata", list(chiavi) == ["blend-9.9"] and "/lingue/en-9.9.json" in chiavi["blend-9.9"], json.dumps(chiavi)); await pg.close()
                await c.close()
        print("5) dati scaricati alla prima visita e alla seconda, copia salvata compresa")
        for v, dove in (("1.17", f"{TMP}/1.17"), (V, QUI)):
            c = await b.new_context(**K); await online(dove); pg = await c.new_page(); t = []
            for _ in range(2):
                await pg.goto(B); await pg.wait_for_timeout(4500); t.append((await (await pg.request.get(B + "__traffico")).json()))
            print(f"        {v}: prima {t[0]['kb']} KB in {len(t[0]['file'])} richieste, seconda {t[1]['kb']} KB in {len(t[1]['file'])}"); await c.close()
        print("6) pagina Gestione rimasta vecchia, con il sito nuovo")
        c = await b.new_context(service_workers="block", **K); await online(QUI, lambda d: shutil.copy(f"{TMP}/1.15/public/gestione.html", d + "/public/gestione.html")); pg = await c.new_page(); n = [0]; pg.on("framenavigated", lambda f: n.__setitem__(0, n[0] + 1)); await pg.goto(B + "gestione.html"); await pg.wait_for_timeout(1800); dire("non gira a vuoto", n[0] <= 2, f"riaperture {n[0]}"); await c.close()
        await b.close(); giu(); shutil.rmtree(TMP, ignore_errors=True)
        print("RISULTATO:", "tutto bene" if not bad else "DA GUARDARE: " + "; ".join(bad)); sys.exit(1 if bad else 0)
asyncio.run(main())
