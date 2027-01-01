# Sito ordini online BLEND Marina di Pisa

Il sito vive su **GitHub** (questo repository, ramo **cloudflare**) e va online con **Cloudflare**: ogni modifica caricata
su GitHub viene pubblicata da sola in circa due minuti su **https://blend.nologohub.com**.
In fondo al sito c'è scritto il numero di versione: così si vede subito quale è online (elenco in `VERSIONI.md`).

## Com'è fatto

| Cartella o file | A cosa serve |
|---|---|
| `sito/` | **Quello che si modifica**: pagine, codice (`app.js`, con menu e prezzi), stile, pagina Gestione |
| `traduzioni/` | I testi nelle altre lingue |
| `public/` | Quello che va online. Pagine, codice, stile e lingue li crea il programma qui sotto: **non si toccano a mano** |
| `worker/` | Il server: scontrini, esauriti, gestione, statistiche, pagamento online |
| `strumenti/pubblica.mjs` | Controlla tutto e prepara `public/` |
| `strumenti/sito-di-prova.mjs` | Il sito sul proprio computer, con archivi e banca finti |
| `prove/` | Le prove automatiche |
| `wrangler.jsonc` | Configurazione di Cloudflare (archivi, limiti di richieste) |

Solo `public/` si può scaricare dal sito: il resto non esce mai.

## Pubblicare una modifica

1. Modificare i file in `sito/` (o `traduzioni/`), aumentare `APP_VERSION` in `sito/app.js` e descrivere la versione in `VERSIONI.md`.
2. `node strumenti/pubblica.mjs`: controlla e crea i file di `public/`. Se qualcosa non torna **non scrive niente** e dice cosa:
   elementi mancanti nella pagina, prezzi strani, foto che non ci sono, allergeni scritti per un piatto che non esiste,
   traduzioni sbagliate, numero di versione già usato. Aggiorna anche il listino del server, che nasce dagli stessi dati.
3. `bash prove/tutte.sh`: tutte le prove (circa 12 minuti).
4. Caricare su GitHub. Per tornare indietro: Cloudflare → Worker `app-blend` → Deployments → versione precedente → Rollback.

Codice e stile vanno online compattati se nel computer c'è `esbuild`; senza funziona tutto uguale, pesa solo di più.

**Perché il numero di versione è nel nome dei file.** Ogni pagina chiama i file della sua versione (`app-1.18.js`, …): una
pagina vecchia rimasta su un telefono non si può mescolare con il codice nuovo (è quello che bloccò il sito il 27 dicembre 2026).
I file delle ultime 12 versioni restano online per chi ha ancora la pagina vecchia.

**Quando la vedono i clienti.** Il sito si apre dalla copia salvata sul telefono (apertura immediata) e intanto scarica la
versione nuova, tutta insieme o per niente: dopo un aggiornamento si vede dalla seconda apertura. Per vederla subito: aprire,
chiudere, riaprire.

**Se il sito non parte** (rete, browser troppo vecchio, errore) si ripara da solo una volta; se non basta compare un avviso
con "Riprova" e "Ordina su WhatsApp".

## Menu, prezzi, foto

Tutto in `sito/app.js`, nella prima parte. I prezzi si scrivono una volta sola: il server usa gli stessi.
Indicazioni (vegano, piccante, surgelato) nelle righe dopo `MENU_INFO`.

**Allergeni** (`MENU_INFO`, sempre in `sito/app.js`). Una riga per piatto o variante, con le sigle; **un `?` in fondo vuol dire elenco
da completare**: il sito mostra gli allergeni evidenti dagli ingredienti, aggiunge "può contenerne altri: chiedi al personale" (con un
tocco parte la domanda su WhatsApp) e non lo propone con i filtri "Senza glutine" e "Senza latte". Quando il locale conferma l'elenco
completo si corregge la riga e si toglie il `?`. `node strumenti/pubblica.mjs --controlla` scrive quali mancano ancora. Gli ingredienti
che si possono aggiungere a un piatto hanno le loro sigle in `ADD_INFO`: si sommano a quelle del piatto.

Per una foto: mettere il file in `public/` e aggiungere al piatto `img: "nome.jpg"`.
**Un piatto nuovo o una descrizione cambiata vogliono anche la loro riga in `traduzioni/menu.txt`**, altrimenti nelle altre
lingue si vedono in italiano (il programma lo segnala).

## Lingue

Italiano, inglese, francese, tedesco e spagnolo. La lingua la decide il telefono; il pulsante 🌐 in alto la cambia a mano.
Messaggio WhatsApp e scontrino sono sempre in italiano. Testi in `traduzioni/menu.txt` (piatti e ingredienti) e
`traduzioni/pagina.txt` (pulsanti e avvisi), una riga per testo: italiano | inglese | francese | tedesco | spagnolo.

## Gestione: prodotti esauriti e servizi da fermare

Il locale apre `blend.nologohub.com/gestione.html`, inserisce il PIN e tocca i prodotti (o le varianti, o gli ingredienti
delle poké) finiti. Un ingrediente finito sparisce dalle poké e dalle aggiunte ai piatti; i piatti che lo contengono già (es. Manushi con
il salmone) vanno segnati a parte. Sul sito compaiono come "Esaurito" e non si possono ordinare; chi ha già la pagina aperta lo vede quando
ci torna, quando apre il carrello e comunque entro un minuto se ha qualcosa nel carrello.

- Più telefoni possono lavorare insieme: si manda solo ciò che si tocca, e ognuno vede le modifiche degli altri entro un minuto.
- Senza rete la modifica resta in coda e si salva da sola quando la rete torna (non chiudere la pagina).
- Se un ordine arriva lo stesso con un prodotto esaurito (inviato un attimo prima), lo scontrino lo scrive in ATTENZIONE.
- L'elenco sta nell'archivio D1, con una copia in KV che si usa se D1 non risponde. Se non risponde nessuno dei due, il menu
  resta tutto ordinabile.

**Sono al Piccinino.** Si accende scrivendo il numero in `piccininoNumber` (CONFIG di `sito/app.js`, solo cifre con prefisso
39); il supplemento è `piccininoFee`. Senza numero la scelta non compare da nessuna parte. In emergenza si ferma dal primo
interruttore della pagina Gestione.

## Scontrino da stampare (stampante termica 80 mm)

In fondo a ogni messaggio WhatsApp c'è il link "Scontrino da stampare". Dal telefono del locale si tocca il link e, sul telefono
Android con RawBT, lo scontrino parte da solo (PDF largo 80 mm, area stampata 72 mm). STAMPA serve per ristampare; "Altro
metodo" e "Apri il PDF" restano per le emergenze.

- Prezzi e totale li ricalcola il server dal listino. Se il cliente ha visto un totale diverso, o se il listino non torna
  (pagina del cliente vecchia), lo scontrino lo scrive in un riquadro ATTENZIONE.
- Lo scontrino resta su Cloudflare 48 ore, poi si cancella da solo. Il link ha un codice casuale di 20 caratteri: chi non ha il
  messaggio non può aprirlo. Il messaggio WhatsApp resta l'ordine completo: se il link non si apre, vale il messaggio.
- Se il telefono del cliente è senza rete nel momento dell'invio, lo scontrino parte da solo appena torna (finché il sito resta
  aperto): se il link dice "non disponibile" su un ordine appena arrivato, riaprirlo dopo un minuto.
- Se il cliente torna indietro e rimanda lo stesso ordine entro 30 minuti, il **codice ordine resta uguale**: due messaggi con lo
  stesso codice sono lo stesso ordine, vale l'ultimo.

## Statistiche anonime (Gestione → Statistiche)

Ogni ordine inviato dal sito aggiunge solo contatori anonimi: prodotti e misure, ingredienti e scelte, giorno, ora e modalità,
incasso. Mai nome, telefono, indirizzo, note, allergie, codice ordine o indirizzo IP: per questo si possono tenere senza
scadenza. Archivio D1 `blend-statistiche` (gratuito), tabelle create da sole. Senza D1 il sito funziona uguale.

## Pagamento online con Banca Sella (pronto, spento)

1. Inserire su Cloudflare, come *Secret*, `AXERVE_SHOP_LOGIN`, `AXERVE_API_KEY`, `AXERVE_ENV` (`test` per le prove, poi `live`) e
   `BLEND_SIGNING_KEY` (frase casuale di almeno 40 caratteri).
2. Accendere: `onlinePayment.enabled: true` in `sito/app.js`. La pagina della banca si apre in italiano, o in inglese per chi usa il
   sito in un'altra lingua. Chi paga e chiude la pagina della banca senza tornare ritrova "Pagamento riuscito" riaprendo il sito
   (entro 3 ore); chi annulla ritrova i dati già scritti.
3. Prove con `AXERVE_ENV = test`: riuscito, annullato, carta rifiutata, Apple Pay e Google Pay. Nel messaggio compare
   "(PROVA, non valido)". Poi chiavi vere, `live`, un ordine piccolo vero rimborsato dal back office.

Ogni giorno: un ordine "PAGATO ONLINE" si prepara solo dopo averlo trovato nel back office di Banca Sella con lo stesso codice
ordine e lo stesso importo.

## Protezioni attive

- Totale ricalcolato dal server; codice ordine dei pagamenti creato dal server; ricevuta firmata per la verifica; conta solo
  l'importo esatto; solo la pagina di Banca Sella come destinazione.
- Limiti al minuto per ogni collegamento (con IPv6 per rete, così non basta cambiare indirizzo): 10 pagamenti, 30 verifiche,
  60 letture degli esauriti, 10 scontrini salvati e 30 aperti, 8 tentativi di PIN (con risposta rallentata), 60 modifiche da un
  tablet già riconosciuto. In più un freno generale di 60 tentativi di PIN al minuto da tutti gli indirizzi insieme.
- Il PIN viaggia una volta sola: poi il telefono usa un pass firmato (un anno con "Ricorda", altrimenti 12 ore). Cambiando il
  PIN su Cloudflare tutti i pass smettono di valere.
- Le funzioni accettano solo richieste dalle pagine del sito, in formato JSON e di dimensione limitata.
- CSP con impronte e Trusted Types; niente codice inserito nella pagina; testo del cliente ripulito (anche da caratteri
  invisibili) e mai in grado di imitare le righe ufficiali del messaggio.
- Registro di Cloudflare: solo gli errori (3 giorni), mai indirizzo IP o link degli scontrini (`invocation_logs: false` in
  `wrangler.jsonc`). Le pagine aperte senza https passano da sole alla connessione protetta.
- Sul telefono del cliente restano solo il carrello (12 ore, senza dati personali), i prodotti dell'ultimo ordine per "Riordina"
  (90 giorni) e, finché non finisce l'invio, l'ordine in attesa di pagamento (3 ore) o il secondo messaggio per il Piccinino (30 minuti).

## Cosa nessun sito può impedire

- Il cliente può modificare il messaggio WhatsApp prima di inviarlo: ricontrollare il totale sullo scontrino e i pagamenti nel
  back office della banca. Per ordini sospetti, richiamare il cliente.
- La sicurezza dipende da chi entra in GitHub, Cloudflare, email e banca: verifica in due passaggi ovunque, accesso a pochissime persone.

## Configurazione di Cloudflare (già fatta, serve solo per rifarla)

Workers & Pages → Create → Import a repository → `michebazza/app_blend`, ramo `cloudflare`, comando `npx wrangler deploy`.
Archivi KV `blend-esauriti` e D1 `blend-statistiche`: i loro ID sono in `wrangler.jsonc`. Worker → Settings → Variables and
Secrets: `BLEND_GESTIONE_PIN` (almeno 8 cifre, non una data né una sequenza) e, per i pagamenti, quelli scritti sopra;
facoltativo `SITE_URL`. **I segreti non vanno mai scritti nel codice, in chat o su WhatsApp.** Il
repository è pubblico: chiunque può leggere il codice (segreti non ce ne sono, e il PIN delle prove è finto: quello vero deve essere diverso).
Per renderlo privato: GitHub → Settings → General → Danger Zone → Change visibility; Cloudflare continua a pubblicare. Se cambia l'indirizzo del sito:
righe `og:url`, `og:image` e `canonical` in `sito/index.html`, e `MAIN_ORIGIN` in `worker/index.mjs`.

## Dati ancora da inserire (in `sito/app.js`, sezione CONFIGURAZIONE)

Telefono, Instagram, orari e giorni di chiusura, zone di consegna e ordine minimo, allergeni dei prodotti che nel menu del
locale mancano, numero WhatsApp del Piccinino. Sul telefono del locale deve restare attivo il timer dei messaggi temporanei di
WhatsApp a 90 giorni: l'informativa lo dichiara.
