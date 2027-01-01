#!/bin/bash
# Tutte le prove, una dopo l'altra (circa 12 minuti). Servono Node 22 e Python con Playwright.   bash prove/tutte.sh
cd "$(dirname "$0")/.." || exit 1
node strumenti/pubblica.mjs --controlla || exit 1
node --test > /tmp/prove-server.txt 2>&1; ok=$?; grep -a "^not ok\|^# pass\|^# fail" /tmp/prove-server.txt
P=8790; pkill -f "sito-di-prova.mjs $PWD $P"; node strumenti/sito-di-prova.mjs "$PWD" $P > /tmp/sito-di-prova.txt 2>&1 & S=$!
for i in $(seq 20); do sleep .3; curl -s -o /dev/null http://127.0.0.1:$P/ && break; done
for t in attacchi ordine allergeni imprevisti gestione prezzi lingue piccinino aggiornamenti; do
  curl -s http://127.0.0.1:$P/__reset > /dev/null; echo "== $t"; python3 -W ignore prove/browser/$t.py > /tmp/prova-$t.txt 2>&1 || ok=1
  grep -a "MALE\|FALLITO\|Error\|RISULTATO" /tmp/prova-$t.txt
done
# Il pagamento online è spento nel sito: si prova su una copia in cui è acceso, con la banca finta
echo "== pagamento (copia del sito con il pagamento acceso)"; T=$(mktemp -d); cp -r sito public worker traduzioni strumenti VERSIONI.md LEGGIMI.md "$T"
python3 - "$T/sito/app.js" <<'PY'
import sys; f = sys.argv[1]; s = open(f, encoding="utf8").read(); i = s.index("onlinePayment: {"); j = s.index("enabled: ", i)
open(f, "w", encoding="utf8").write(s[:j] + "enabled: true" + s[s.index(",", j):])
PY
node "$T/strumenti/pubblica.mjs" --riscrivi > /dev/null || ok=1
node "$T/strumenti/sito-di-prova.mjs" "$T" 8791 > /dev/null 2>&1 & C=$!
for i in $(seq 20); do sleep .3; curl -s -o /dev/null http://127.0.0.1:8791/ && break; done
python3 -W ignore prove/browser/pagamento.py http://127.0.0.1:8791/ > /tmp/prova-pagamento.txt 2>&1 || ok=1
grep -a "MALE\|Error\|RISULTATO" /tmp/prova-pagamento.txt; kill $C 2>/dev/null; rm -rf "$T"
kill $S 2>/dev/null; [ $ok = 0 ] && echo "TUTTO BENE" || echo "QUALCOSA DA GUARDARE (dettagli in /tmp/prova-*.txt)"; exit $ok
