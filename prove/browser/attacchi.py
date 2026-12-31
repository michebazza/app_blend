# Batteria di tentativi di attacco contro le funzioni di pagamento (server di prova con Banca Sella simulata)
import json, urllib.request, urllib.error, base64, hmac, hashlib
import sys
B = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8790/").rstrip("/")
ok_cart = [{"type": "menu", "sec": "caffetteria", "name": "Tè caldo o tisana", "qty": 1}]
def call0(path, body=None, headers=None, method=None, raw=None):
    h = {"Content-Type": "application/json", "Sec-Fetch-Site": "same-origin"}
    h.update(headers or {})
    h = {k: v for k, v in h.items() if v is not None}
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    req = urllib.request.Request(B + path, data=data, headers=h, method=method or ("POST" if data else "GET"))
    try:
        r = urllib.request.urlopen(req); return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()
def reset(): urllib.request.urlopen(B + "/__reset")
def call(path, *a, **k):
    if path.startswith("/api/verifica"): reset()
    return call0(path, *a, **k)
def crea(body, noreset=False, **kw):
    if not noreset: reset()
    return call("/api/crea-pagamento", body, **kw)
base = {"mode": "asporto", "name": "Mario Rossi", "email": "mario@esempio.it", "cart": ok_cart}
results = []
def check(label, got, expect_status):
    status = got[0]
    good = status in (expect_status if isinstance(expect_status, tuple) else (expect_status,))
    results.append(good)
    print(("OK  " if good else "FALLITO"), f"{label:62s} -> {status} {got[1][:90]}")

reset()
check("Ordine normale", crea(base), 200)
check("Modalità nascosta 'toString'", crea({**base, "mode": "toString"}), 400)
check("Modalità '__proto__'", crea({**base, "mode": "__proto__"}), 400)
check("Misura poké 'constructor'", crea({**base, "cart": [{"type": "poke", "size": "constructor", "cutlery": "Posate", "selected": {"base": ["Riso sushi"]}, "qty": 1}]}), 400)
check("selected come lista", crea({**base, "cart": [{"type": "poke", "size": "Medio", "cutlery": "Posate", "selected": ["Riso sushi"], "qty": 1}]}), 400)
check("Piatto inventato", crea({**base, "cart": [{"type": "menu", "sec": "caffetteria", "name": "Caffè gratis", "qty": 1}]}), 400)
check("Variante inventata", crea({**base, "cart": [{"type": "menu", "sec": "caffetteria", "name": "Cappuccino", "option": "Gratis", "qty": 1}]}), 400)
check("Ingrediente aggiunto su un caffè", crea({**base, "cart": [{"type": "menu", "sec": "caffetteria", "name": "Tè caldo o tisana", "added": ["Tonno crudo"], "qty": 1}]}), 400)
check("Ingrediente doppio per pagare due volte meno? (duplicati)", crea({**base, "cart": [{"type": "menu", "sec": "poke-proposte", "name": "Manushi", "removed": ["Mango", "Mango"], "qty": 1}]}), 400)
check("Quantità 0", crea({**base, "cart": [{**ok_cart[0], "qty": 0}]}), 400)
check("Quantità 1.5", crea({**base, "cart": [{**ok_cart[0], "qty": 1.5}]}), 400)
check("Quantità come testo '5'", crea({**base, "cart": [{**ok_cart[0], "qty": "5"}]}), 400)
check("101 pezzi (oltre il limite di 100)", crea({**base, "cart": [{**ok_cart[0], "qty": 50}, {**ok_cart[0], "qty": 50}, {**ok_cart[0], "qty": 1}]}), 400)
reset()
check("Prezzo inviato dal cliente (deve essere ignorato)", crea({**base, "total": 0.01, "cart": [{**ok_cart[0], "price": 0.01}]}), 200)
print("    totale calcolato dal server:", json.loads(crea({**base, "cart": [{**ok_cart[0], "price": 0.01}]})[1])["total"])
check("Email di 71 caratteri", crea({**base, "email": "a" * 60 + "@esempio.it"}), 400)
check("Email con caratteri strani", crea({**base, "email": "<script>@x.it"}), 400)
check("Nome di 1 carattere", crea({**base, "name": "X"}), 400)
reset()
check("Richiesta da un altro sito (Sec-Fetch-Site: cross-site)", crea(base, headers={"Sec-Fetch-Site": "cross-site"}), 403)
check("Origin estraneo da browser vecchio (senza Sec-Fetch-Site)", crea(base, headers={"Sec-Fetch-Site": None, "Origin": "https://sito-malevolo.example"}), 403)
check("Richiesta da un sottodominio (Sec-Fetch-Site: same-site)", crea(base, headers={"Sec-Fetch-Site": "same-site"}), 403)
check("Richiesta da barra indirizzi/link (Sec-Fetch-Site: none)", crea(base, headers={"Sec-Fetch-Site": "none"}), 403)
check("Browser vecchio dallo stesso indirizzo (Origin = sito)", crea(base, headers={"Sec-Fetch-Site": None, "Origin": B}), 200)
check("Sito aperto da un dominio proprio (same-origin)", crea(base, headers={"Origin": "https://www.blend-esempio.it"}), 200)
check("Formato text/plain (trucco dei form di altri siti)", crea(base, headers={"Content-Type": "text/plain"}), 415)
check("Corpo enorme (Content-Length 50000)", crea(None, raw=b"x" * 50000), 413)
check("JSON non valido", crea(None, raw=b"{non json"), 400)
check("Metodo GET sulla creazione", call("/api/crea-pagamento", method="GET"), 405)
reset()
st, txt = crea({**base, "orderCode": "BL0912-0030-ZZZZZZ"})
d = json.loads(txt)
check("Codice ordine imposto dal cliente (deve essere ignorato)", (200 if d.get("orderCode") != "BL0912-0030-ZZZZZZ" else 999, d.get("orderCode")), 200)
code, receipt, cents = d["orderCode"], d["receipt"], round(d["total"] * 100)
check("Verifica SENZA ricevuta", call(f"/api/verifica-pagamento?ordine={code}&importo={cents}"), 403)
check("Verifica con ricevuta inventata", call(f"/api/verifica-pagamento?ordine={code}&importo={cents}&r=abc"), 403)
check("Verifica cambiando l'importo (ricevuta di un altro importo)", call(f"/api/verifica-pagamento?ordine={code}&importo=1&r={receipt}"), 403)
check("Verifica corretta, non ancora pagato", call(f"/api/verifica-pagamento?ordine={code}&importo={cents}&r={receipt}"), 200)
print("    risposta:", call(f"/api/verifica-pagamento?ordine={code}&importo={cents}&r={receipt}")[1])
urllib.request.urlopen(B + f"/__banca?paga={code}&importo=0.50")      # la banca dice: pagati solo 0,50 €
st, txt = call(f"/api/verifica-pagamento?ordine={code}&importo={cents}&r={receipt}")
check("Pagato un importo DIVERSO dall'ordine -> non deve risultare pagato", (200 if json.loads(txt)["paid"] is False else 999, txt), 200)
urllib.request.urlopen(B + f"/__banca?paga={code}&importo={d['total']:.2f}")
st, txt = call(f"/api/verifica-pagamento?ordine={code}&importo={cents}&r={receipt}")
check("Pagato l'importo giusto -> pagato", (200 if json.loads(txt)["paid"] is True else 999, txt), 200)
check("Verifica con codice malformato", call("/api/verifica-pagamento?ordine=../../etc&importo=1&r=x"), 400)
reset()
codes = set()
for i in range(10):
    st, txt = crea(base, noreset=True); codes.add(json.loads(txt).get("orderCode"))
check("10 creazioni nello stesso minuto: codici tutti diversi", (200 if len(codes) == 10 else 999, f"{len(codes)} codici diversi su 10"), 200)
check("11ª richiesta nello stesso minuto (limite 10/min)", crea(base, noreset=True), 429)
check("12ª richiesta", crea(base, noreset=True), 429)
print("    chiamate arrivate alla banca in tutto il test:", json.load(urllib.request.urlopen(B + "/__banca"))["calls"])
print()
for f in ["_headers", "_redirects", "netlify/functions/lib/sicurezza.mjs", "netlify/functions/lib/axerve.mjs", "netlify/functions/crea-pagamento.mjs", "netlify/functions/lib/listino.mjs", "netlify.toml", "package.json", "LEGGIMI.md", "LEGGIMI-PAGAMENTI.md"]:
    check(f"File interno /{f} non scaricabile", call("/" + f, method="GET"), 404)
check("La pagina principale si apre", call("/", method="GET"), 200)
print()
print("RISULTATO:", sum(results), "superati su", len(results))
