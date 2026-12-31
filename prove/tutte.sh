#!/bin/bash
# Tutte le prove, una dopo l'altra (circa 10 minuti). Servono Node 22 e Python con Playwright.   bash prove/tutte.sh
cd "$(dirname "$0")/.." || exit 1
node strumenti/pubblica.mjs --controlla || exit 1
node --test > /tmp/prove-server.txt 2>&1; ok=$?; grep -a "^not ok\|^# pass\|^# fail" /tmp/prove-server.txt
P=8790; pkill -f "sito-di-prova.mjs $PWD $P"; node strumenti/sito-di-prova.mjs "$PWD" $P > /tmp/sito-di-prova.txt 2>&1 & S=$!
for i in $(seq 20); do sleep .3; curl -s -o /dev/null http://127.0.0.1:$P/ && break; done
for t in attacchi ordine gestione prezzi lingue piccinino aggiornamenti; do
  curl -s http://127.0.0.1:$P/__reset > /dev/null; echo "== $t"; python3 -W ignore prove/browser/$t.py > /tmp/prova-$t.txt 2>&1 || ok=1
  grep -a "MALE\|FALLITO\|Error\|RISULTATO" /tmp/prova-$t.txt
done
kill $S 2>/dev/null; [ $ok = 0 ] && echo "TUTTO BENE" || echo "QUALCOSA DA GUARDARE (dettagli in /tmp/prova-*.txt)"; exit $ok
