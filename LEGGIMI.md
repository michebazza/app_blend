# Sito ordini online BLEND Marina di Pisa

Il sito vive su **GitHub** (questo repository) e va online con **Cloudflare**:
ogni modifica caricata su GitHub viene pubblicata da sola in circa un minuto.
In fondo al sito c'è scritto il numero di versione: così si vede subito quale è online
(l'elenco delle modifiche è in `VERSIONI.md`).

## Com'è fatto

| Cartella o file | A cosa serve |
|---|---|
| `public/` | Le pagine e i file del sito (escono così come sono) |
| `public/_headers` | Protezioni del browser per tutte le pagine |
| `public/gestione.html` | Pagina del locale per segnare i prodotti esauriti (con PIN) |
| `worker/` | Il "server": pagamento online, verifica, esauriti, gestione |
| `wrangler.jsonc` | Configurazione di Cloudflare (indirizzi del server, archivio, limiti) |

Il codice del server e le istruzioni stanno fuori da `public/`: non sono scaricabili dal sito.

## Prima messa online su Cloudflare (una volta sola)

1. Creare un account su **dash.cloudflare.com** (gratuito) e attivare la **verifica in due passaggi**.
2. **Workers & Pages → Create → Import a repository** → collegare GitHub → scegliere `michebazza/app_blend`
   e il ramo **cloudflare** (quando tutto funziona lo si porta su `main`). Lasciare il comando di
   pubblicazione proposto (`npx wrangler deploy`).
3. **Archivio esauriti:** Storage & Databases → **KV** → Create → nome `blend-esauriti`.
   Copiare il suo **ID** e darlo a Claude, che lo scrive in `wrangler.jsonc` al posto di `INSERIRE_ID_KV`.
4. **Segreti:** nel Worker `app-blend` → Settings → **Variables and Secrets** → aggiungere come *Secret*:
   - `BLEND_GESTIONE_PIN`: PIN della gestione esauriti, almeno 8 cifre, non una data né una sequenza.
   - (per il pagamento online, quando arrivano da Banca Sella) `AXERVE_SHOP_LOGIN`, `AXERVE_API_KEY`,
     `AXERVE_ENV` (`test` per le prove, poi `live`), `BLEND_SIGNING_KEY` (frase casuale di almeno 40 caratteri).
   - Facoltativo: `SITE_URL` con il dominio proprio (es. `https://www.blendmarinadipisa.it`).
   I segreti non vanno mai scritti nel codice, in chat o su WhatsApp.
5. Aprire l'indirizzo che Cloudflare assegna (`app-blend.<nome-account>.workers.dev`) e controllare:
   - in fondo alla pagina c'è la versione giusta;
   - `…/gestione.html` chiede il PIN;
   - `…/wrangler.jsonc` e `…/worker/index.mjs` danno "Pagina non trovata".
6. Quando il sito ha il suo indirizzo definitivo, aggiornare in `public/index.html` le righe `og:url` e
   `og:image` (anteprima del link condiviso). Lo fa Claude.

## Aggiornamenti

Claude prepara le modifiche, le prova e le carica su GitHub con un nuovo numero di versione.
Cloudflare le pubblica da solo. Per tornare a una versione precedente: Cloudflare → Worker →
Deployments → scegliere la versione → Rollback.

## Prodotti esauriti

Il locale apre `INDIRIZZO-DEL-SITO/gestione.html`, inserisce il PIN e tocca i prodotti (o le singole varianti,
o gli ingredienti delle poké) finiti. Sul sito compaiono come "Esaurito" e non si possono ordinare; il
pagamento online li rifiuta. Una modifica può impiegare fino a circa un minuto per arrivare a tutti.
Se l'archivio non risponde, il menu resta tutto ordinabile.

## Pagamento online con Banca Sella (Apple Pay, Google Pay, carte)

1. Chiedere a Banca Sella: Axerve Ecommerce Solutions con API REST e pagina di pagamento standard,
   Apple Pay e Google Pay, ambiente di prova (sandbox) con carte di prova, accesso al back office,
   email di avviso per ogni pagamento, condizioni economiche.
2. Inserire su Cloudflare i segreti `AXERVE_…` e `BLEND_SIGNING_KEY` (punto 4 sopra).
3. Chiedere a Claude di accendere il pagamento online (`onlinePayment.enabled: true` in `public/app.js`).
4. Prove con `AXERVE_ENV = test`: pagamento riuscito, annullato, carta rifiutata, Apple Pay e Google Pay.
   Nel messaggio compare "(PROVA, non valido)".
5. Pagamenti veri: chiavi vere, `AXERVE_ENV = live`, un ordine piccolo vero poi rimborsato dal back office.

Ogni giorno: un ordine "PAGATO ONLINE" si prepara solo dopo averlo trovato nel back office di Banca Sella
con lo stesso codice ordine e lo stesso importo.

## Scontrino da stampare (stampante termica 80 mm)

In fondo a ogni messaggio WhatsApp c'è il link "Scontrino da stampare". Dal telefono del locale si tocca il
link e sul telefono Android con RawBT lo scontrino parte da solo (PDF largo 80 mm, area stampata 72 mm, alto
quanto l'ordine, nero su bianco). Il pulsante STAMPA della pagina serve per ristampare; "Altro metodo" e
"Apri il PDF" restano per le emergenze.

- Prezzi e totale dello scontrino li ricalcola il server dal listino. Se il cliente ha visto un totale
  diverso, o se il listino non torna (pagina del cliente vecchia), lo scontrino lo scrive in un riquadro
  ATTENZIONE.
- Lo scontrino resta nell'archivio KV di Cloudflare per 48 ore, poi si cancella da solo. Il link ha un
  codice casuale di 20 caratteri: chi non ha il messaggio non può aprirlo.
- Il messaggio WhatsApp resta l'ordine completo: se il link non si apre, vale il messaggio.

## Statistiche anonime (Gestione → Statistiche)

Ogni ordine inviato dal sito aggiunge solo contatori anonimi: prodotti e misure, ingredienti e scelte, giorno,
ora e modalità, incasso. Mai nome, telefono, indirizzo, note, allergie, codice ordine o indirizzo IP: per questo
si possono tenere senza scadenza. Si vedono nella pagina Gestione (stesso PIN), per oggi, 7 e 30 giorni e 12 mesi.

Archivio D1 (gratuito) `blend-statistiche`, collegato in `wrangler.jsonc` (binding `BLEND_DB`).
Le tabelle si creano da sole al primo ordine. Senza D1 il sito funziona uguale, solo senza statistiche.

## Sono al Piccinino

Si accende scrivendo il numero in `piccininoNumber` (CONFIG di `public/app.js`, solo cifre con prefisso 39) e rigenerando
il listino del server; il supplemento è `piccininoFee`. Senza numero la scelta non compare da nessuna parte.
In emergenza si ferma dalla pagina Gestione, primo interruttore in alto: sul sito sparisce entro circa un minuto.

## Lingue

Italiano, inglese, francese, tedesco e spagnolo. La lingua la decide il telefono (piccolo script all'inizio di
`public/index.html`); il pulsante 🌐 in alto la cambia a mano. Messaggio WhatsApp e scontrino sono sempre in italiano.
I testi stanno in `traduzioni/menu.txt` (piatti e ingredienti) e `traduzioni/pagina.txt` (pulsanti e avvisi), una riga
per testo: italiano | inglese | francese | tedesco | spagnolo. Dopo una modifica: `node traduzioni/crea-lingue.mjs`,
che riscrive `public/lingue/*.json`. **Quando si aggiunge un piatto o si cambia una descrizione va aggiunta anche la sua
riga**: un testo senza traduzione si vede in italiano.

## Pubblicare una versione (importante)

Si modificano `public/app.js`, `public/styles.css`, `public/gestione.js` e `public/index.html`, si cambia `APP_VERSION` in
`public/app.js` e poi si lancia **`node strumenti/pubblica.mjs`**: crea `app-<versione>.js`, `styles-<versione>.css` e
`gestione-<versione>.js` e aggiorna pagine e service worker. Senza questo passo le modifiche non arrivano ai clienti.
I file delle ultime 12 versioni restano sul sito: servono ai telefoni che hanno ancora la pagina vecchia.

## Aggiornamenti e apertura veloce

Il sito si apre dalla copia salvata sul telefono (apertura immediata) e intanto scarica la versione nuova:
dopo un aggiornamento, i clienti la vedono dalla seconda apertura. Per vederla subito: aprire, chiudere, riaprire.
La stessa regola vale anche per la memoria normale del browser (file `_headers`: pagina, stile e codice), che
serve all'iPhone quando apre l'app "a freddo" dopo una pausa. Il logo della pagina di caricamento è scritto dentro
la pagina, così la pagina di caricamento si disegna completa senza aspettare altri file.

## Protezioni attive

- Totale ricalcolato dal server dal listino; codice ordine creato dal server; ricevuta firmata per la
  verifica; conta solo l'importo esatto; solo la pagina di Banca Sella come destinazione.
- Limiti di richieste per indirizzo IP: 10/min per aprire un pagamento, 30/min per verificarlo,
  60/min per l'elenco esauriti, 8/min per i tentativi di PIN (con risposta rallentata), 10/min per
  salvare uno scontrino, 30/min per aprirlo.
- Le funzioni accettano solo richieste dalle pagine del sito, in formato JSON e di dimensione limitata.
- Pagine protette da CSP con Trusted Types; niente codice inserito nella pagina; testo del cliente ripulito
  (anche da caratteri invisibili) e mai in grado di imitare le righe ufficiali del messaggio.
- Sul telefono restano solo il carrello (12 ore, senza dati personali), l'ordine in attesa di pagamento
  (3 ore) e i prodotti dell'ultimo ordine per "Riordina" (90 giorni, mai dati personali).

## Cosa nessun sito può impedire

- Il cliente può modificare il messaggio WhatsApp prima di inviarlo: ricontrollare il totale sul listino
  e i pagamenti nel back office della banca.
- Ordini scherzo: per quelli sospetti richiamare il cliente.
- Siti copia: usare un dominio proprio e indicarlo sempre (social, vetrina, scontrini).
- Account: la sicurezza dipende da chi entra in GitHub, Cloudflare, email e back office della banca.
  Verifica in due passaggi ovunque e accesso a pochissime persone.

## Dati da completare (in `public/app.js`, sezione CONFIGURAZIONE)

Titolare, indirizzo, partita IVA ed email sono inseriti. Sul telefono del locale deve restare attivo il timer
dei messaggi temporanei di WhatsApp a 90 giorni: l'informativa lo dichiara.

Ancora da inserire:

Telefono, Instagram, orari e giorni di chiusura, zone di consegna e ordine minimo, allergeni dei prodotti che nel menu
del locale mancano. Prezzi e piatti si cambiano in `public/app.js`; Claude riallinea anche il listino del
server (`worker/lib/listino.mjs`), altrimenti il pagamento online si blocca per sicurezza.
