# Versioni del sito BLEND

Ogni consegna ha un numero. Il numero è scritto anche in fondo al sito ("Versione …"),
così si vede subito quale versione è online.

## 1.19 – 2 gennaio 2027 (seconda revisione: contenuti, imprevisti, accessibilità, regole)
Allergeni (più prudenti)
- Aggiungendo un ingrediente a un piatto si aggiornano anche gli allergeni (es. Elicous con la feta: ora compare Latte).
- Pancake con la Nutella: mancavano frutta a guscio e soia. Cappuccino con sciroppo: ora rimanda al personale.
- Dove il menu del locale non dà l'elenco, o la ricetta è cambiata, si vedono gli allergeni evidenti dagli ingredienti e la frase
  "può contenerne altri: chiedi al personale": un tocco apre WhatsApp con la domanda pronta. Prima la Vellutata, i tre latti
  colorati vegani e il cornetto vegano sembravano avere l'elenco completo, e uscivano con i filtri "Senza glutine" o "Senza latte".
- Un ingrediente segnato esaurito non si può più aggiungere nemmeno ai piatti del menu; lo scontrino lo segnala.
Imprevisti di tutti i giorni
- Il numerino sul carrello era bianco su bianco: non si leggeva su nessun telefono.
- Doppio tocco su "Invia": WhatsApp si apriva due volte e partivano due scontrini.
- Senza rete al momento dell'invio, o con tanti clienti insieme sul Wi-Fi del locale, lo scontrino si perdeva: ora riparte da solo.
- Sito aperto due volte (QR inquadrato di nuovo): vale il carrello più recente, e se l'ordine è già partito si svuota anche l'altro.
- Android con "Scurisci i siti" acceso: il sito diventava nero e il logo spariva. Ora tiene i suoi colori.
- Gli avvisi compaiono davanti alle finestre aperte (restavano dietro) e, se lunghi, restano il tempo di leggerli.
- Testo del telefono ingrandito al massimo, tastiera e lettori di schermo: barra del carrello, titolo della pagina e quantità a posto.
- Spazi irregolari sistemati: sotto i filtri del menu, sopra "Orario" nel carrello, tra indirizzo e pulsanti in "Dove siamo".
- Istruzioni per installare l'app aggiornate ai nuovi iPhone e a chi arriva da Instagram o Facebook.
Regole e riservatezza
- Informativa precisa su indirizzo IP, statistiche (importo e modalità) e dati trattati anche fuori dall'Unione Europea. Nel registro
  del server restano solo gli errori: niente indirizzi IP né link degli scontrini. Email del locale anche in fondo alla pagina.
- Scontrino: "Promemoria dell'ordine, non è uno scontrino fiscale". Chi arriva senza https passa da solo alla connessione protetta.
Pagamento online (ancora spento)
- Chi paga e chiude la pagina della banca senza tornare ritrova il pagamento riaprendo il sito (prima il carrello restava pieno e
  poteva pagare due volte). Chi annulla ritrova i dati già scritti. Pagina della banca in inglese per gli stranieri.
Per chi ci lavora
- `strumenti/pubblica.mjs` controlla che gli allergeni tornino con gli ingredienti ed elenca quelli da completare; tre nuove prove
  automatiche (allergeni, imprevisti, pagamento). Nome corretto della birra: Kühbacher.

## 1.18 – 1 gennaio 2027 (revisione completa del codice)
Problemi corretti
- Gestione: due telefoni insieme si cancellavano le modifiche a vicenda; dopo 8 prodotti segnati in un minuto smetteva di
  salvare; una modifica fatta un attimo prima di spegnere lo schermo si perdeva. Ora si manda solo ciò che si tocca, si riprova
  da soli se manca la rete e ogni telefono vede le modifiche degli altri. Il sito vede gli esauriti subito, non dopo un minuto.
- Pagina di stampa: il resto da portare era tagliato ("paga con € 50,00…"). Ora il pagamento si legge per intero, e se il
  cliente ha ordinato qualcosa appena segnato esaurito compare un avviso, anche sullo scontrino.
- Ordine rimandato dopo "No, torna al carrello": tiene lo stesso codice (prima ne nasceva uno nuovo e sembravano due ordini) e
  conta una volta sola nelle statistiche. Ordini molto grandi contati sempre nelle statistiche.
- Il sito cercava 12 foto che non esistono: richieste a vuoto e 12 spazi vuoti nel menu che si chiudevano mentre si scorreva.
- Modulo d'ordine: ogni errore si legge accanto al campo da sistemare, non solo in fondo. Pulsanti + e − più facili da prendere.
- L'ombra della ciotola agganciata a volte non compariva o non spariva. L'avviso di guasto si toglie se il sito poi parte, e su un
  browser troppo vecchio compare subito invece che dopo 20 secondi.
Più veloce e leggero
- Prima visita: da circa 350 a circa 85 KB scaricati. Codice e stile compattati, logo più leggero, niente file scaricati due volte.
- Avvio più rapido e risposta ai tocchi più pronta (niente ricalcoli inutili della pagina). Dopo un aggiornamento anche chi
  usa un'altra lingua riapre subito.
Sicurezza
- Il PIN della gestione viaggia una volta sola; limite sui tentativi anche contro chi cambia indirizzo; scontrini e menu
  funzionano anche se uno dei due archivi è lento o guasto.
Per chi ci lavora
- Sorgenti in `sito/`, file pronti in `public/`; un solo comando controlla e prepara tutto; prove automatiche in `prove/`.

## 1.17 – 30 dicembre 2026
- Consegna a domicilio con pagamento in contanti: è obbligatorio scegliere con quale banconota si paga ("È necessario al
  rider per portarti il resto corretto"). Si propongono solo i tagli che coprono il totale, più "Cifra esatta" e
  "Altra cifra". Il resto si vede subito e arriva già calcolato nel messaggio e sullo scontrino.

## 1.16.2 – 27 dicembre 2026
- Correzione definitiva del blocco: codice e stile hanno il numero di versione nel nome (es. app-1.16.2.js) e la copia
  sul telefono si salva tutta insieme o per niente. Una pagina usa sempre il codice della sua versione.
- Se il sito non riesce comunque a partire, si ripara da solo una volta; se non basta, compare un avviso con
  "Riprova" e "Ordina su WhatsApp". Stessa protezione per la pagina Gestione.

## 1.16.1 – 27 dicembre 2026 (correzione urgente)
- Sui telefoni che avevano già aperto il sito poteva restare salvata la pagina vecchia insieme al codice nuovo: il sito
  si fermava sulla schermata di caricamento. Ora la copia salvata si scarica tutta insieme dal sito, chi è bloccato riparte
  da solo alla prima apertura, e se pagina e codice non corrispondono il sito si ripara e si riapre.

## 1.16 – 27 dicembre 2026
- **"Sono al Piccinino"** (pronta, compare quando si inserisce il numero WhatsApp del Piccinino): quarta modalità,
  € 2,00 su tutto l'ordine, tavolo obbligatorio, si paga al Piccinino.
- Doppio messaggio: prima l'ordine completo al Blend, poi un pulsante grande "Avvisa il Piccinino" con un messaggio breve
  (tavolo, nome, prodotti, totale da incassare). Allergie e note vanno solo al Blend. Se il telefono chiude il sito mentre
  si è su WhatsApp, il secondo passo si ritrova alla riapertura (per 30 minuti).
- Scontrino: "AL PICCININO" e "TAVOLO …" in grande.
- Gestione: interruttore "Ordini dal Piccinino" (Attivi/Fermi) per le emergenze. "Rimetti tutto disponibile" non lo riaccende.
- Aprendo il carrello con la pagina aperta da un po' si ricontrollano esauriti e servizi fermi.

## 1.15 – 27 dicembre 2026
- **Lingue**: il sito si apre da solo nella lingua del telefono: italiano, inglese, francese, tedesco o spagnolo
  (qualsiasi altra lingua: inglese). In alto a destra il pulsante 🌐 permette di cambiarla a mano; il telefono la ricorda.
  Tradotti menu, ingredienti, allergeni, carrello, avvisi e informativa privacy.
- Il messaggio WhatsApp e lo scontrino restano sempre in italiano. Per i clienti stranieri il messaggio ha in più la
  riga "Lingua del cliente". Chi usa un'altra lingua sceglie gli allergeni toccandoli: al locale arrivano in italiano.
- Nuovo prodotto **Acqua** (50 cl, naturale o frizzante, € 1,00) in Bibite & Birre.
- Posate: nuovo pulsante **"Niente, grazie"** (nel messaggio e sullo scontrino: "Posate: Nessuna").
- Barra in alto: logo meno saturo, con il nero virato al verde dell'app.

## 1.14.3 – 15 dicembre 2026
- iPhone, apertura dopo una pausa: schermata nera ridotta al minimo.
  - Il logo della pagina di caricamento è dentro la pagina stessa: la pagina di caricamento si disegna completa
    appena arriva la pagina, senza aspettare nessun altro file (prima l'iPhone poteva restare nero finché non
    arrivavano altri file).
  - Pagina, stile e codice si aprono subito anche dalla memoria normale del telefono, non solo dalla copia del
    service worker (che sull'iPhone, all'avvio a freddo, a volte non interviene). Intanto si scarica la versione
    nuova: gli aggiornamenti si vedono sempre dalla seconda apertura, come prima.

## 1.14.2 – 15 dicembre 2026
- iPhone: al tocco dell'icona, al posto dello schermo nero compare subito un'immagine uguale all'inizio della
  pagina di caricamento (fondo crema, disco bianco con il logo, stessa posizione), finché il sito è pronto.
  13 immagini per i vari modelli di iPhone. Si attiva rimettendo l'icona nella Home.
- Copia salvata più leggera (tolto il logo grande non più usato).

## 1.14.1 – 15 dicembre 2026
- Intestazione: il logo Blend è ripetuto per tutta la larghezza della pagina e la scritta "Ordina online · invio su
  WhatsApp" è centrata sotto.

## 1.14 – 15 dicembre 2026
- Apertura immediata: pagina, stile, codice e logo escono subito dalla copia salvata sul telefono, e la pagina di
  caricamento compare appena il telefono è pronto (prova con rete lentissima: primo disegno in circa 0,05 s invece
  di aspettare la rete). Il resto si carica mentre la pagina di caricamento è già visibile.
- Gli aggiornamenti si scaricano in sottofondo e si vedono dall'apertura successiva.
- Logo della pagina di caricamento leggero (24 KB invece di 179 KB); l'app installata apre direttamente "/"
  (un passaggio di rete in meno).

## 1.13.4 – 15 dicembre 2026
- Rimessa la pagina di caricamento del sito anche nell'app installata (annulla la 1.13.3).

## 1.13.3 – 15 dicembre 2026
- App installata (icona nella Home): niente più pagina di caricamento del sito. Dal tocco dell'icona si vede solo la
  schermata di avvio di Android (che nessun sito può togliere) e poi subito il sito. Nel browser (es. dal QR) la
  pagina di caricamento resta, perché lì è l'unica schermata di attesa.

## 1.13.2 – 15 dicembre 2026
- Avvio dell'app su Android senza "stacco": l'icona è il disco bianco con il logo della pagina di caricamento, e nella
  pagina di caricamento il disco ora sta esattamente al centro dello schermo. La schermata che Android mostra al
  tocco dell'icona coincide così con l'inizio del caricamento; poi compaiono l'anello e le scritte.
- Tolte le icone "maskable" (sui telefoni Samsung creavano un riquadro attorno all'icona nella schermata di avvio).

## 1.13.1 – 15 dicembre 2026
- Logo scontornato bene (sfondo trasparente, anche dentro le lettere) e nuove icone dell'app: su Android la
  schermata di avvio mostra il logo pulito sul fondo crema, senza riquadro bianco né tagli; icone "maskable"
  per la schermata Home.

## 1.13 – 15 dicembre 2026
- Informativa privacy completa: titolare (Michele Bazzarelli – BLEND Marina di Pisa), indirizzo, email per le
  richieste, chat WhatsApp cancellate dopo 90 giorni (messaggi temporanei), tempi del sito e statistiche anonime.
- Piè di pagina con titolare, indirizzo e partita IVA; "Come arrivare" porta all'indirizzo del locale.

## 1.12.1 – 15 dicembre 2026
- Statistiche anonime attivate: collegato l'archivio D1 "blend-statistiche".

## 1.12 – 15 dicembre 2026
- Statistiche anonime nella pagina Gestione (scheda "Statistiche"): ordini, incasso, scontrino medio, modalità,
  poké per misura, prodotti più ordinati, ingredienti e scelte più frequenti, ordini per ora; oggi, 7 e 30 giorni,
  12 mesi. Si salvano solo contatori, mai dati personali. Si attivano collegando l'archivio D1 di Cloudflare.
- Informativa privacy: tempi di conservazione del sito (scontrino 48 ore, registri 3 giorni) e statistiche anonime.

## 1.11 – 15 dicembre 2026
- Nuovo indirizzo ufficiale: https://blend.nologohub.com. Chi apre il vecchio indirizzo
  (app-blend.michebazza.workers.dev) viene portato sulla stessa pagina del nuovo; anche i vecchi link degli
  scontrini. Eccezione: un pagamento online in corso resta sul vecchio indirizzo fino alla fine.
- Anteprima per i social e indirizzo "canonico" aggiornati al nuovo dominio.

## 1.10.4 – 15 dicembre 2026
- Scontrino: la misura della poké è stampata in grande dentro un riquadro ("POKÉ GRANDE", "2x POKÉ PICCOLO")
  sopra ogni poké. Anche la pagina di stampa mostra le misure nel riepilogo.

## 1.10.3 – 15 dicembre 2026
- Schede delle misure della poké (Piccolo, Medio, Grande): non escono più dallo schermo sui telefoni Android
  larghi 360 (es. Samsung S26, Honor), anche con i caratteri ingranditi; più compatte sotto i 370 punti.

## 1.10.2 – 15 dicembre 2026
- Stampa automatica: sul telefono Android del locale, toccando il link su WhatsApp lo scontrino parte subito per
  RawBT, senza altri tocchi (una volta per ordine: tornando indietro non ristampa).
- Collegamento a RawBT nel formato ufficiale (va dritto all'app, senza scegliere); il pulsante STAMPA serve per
  ristampare; "Altro metodo" e "Apri il PDF" restano come riserva.

## 1.10.1 – 15 dicembre 2026
- Il link dello scontrino apre una pagina con un grande pulsante STAMPA che manda il PDF direttamente a RawBT:
  un tocco, senza Condividi. Sopra c'è un riepilogo (modalità, orario, nome, totale, allergie); "Apri il PDF" resta
  per le emergenze.

## 1.10 – 14 dicembre 2026
- Scontrino da stampare: in fondo al messaggio WhatsApp c'è un link che apre un PDF per stampante termica
  (larghezza 80 mm, area stampata 72 mm, altezza in base all'ordine, nero su bianco).
- Sullo scontrino: modalità e orario in grande, allergie in un riquadro, ogni ingrediente della poké sul suo
  rigo, prezzi e totale ricalcolati dal server dal listino, con un avviso se non tornano.
- Lo scontrino resta sul server 48 ore e poi si cancella; informativa privacy aggiornata.

## 1.9.2 – 14 dicembre 2026
- Disegno della poké più grande di circa un quarto, per tutte e tre le misure (gli ingredienti della Piccola si vedono meglio).
- Sotto al prezzo, "Misura · N ingredienti" va a capo pulito sui telefoni stretti invece di essere tagliato.

## 1.9.1 – 14 dicembre 2026
- Filo della salsa sulla poké più sottile (circa metà spessore).

## 1.9 – 14 dicembre 2026
- Poké completa ridisegnata: il riso è una cupola in rilievo che arriva fino al bordo (sparisce la fascia verde scuro), con ombra e riflesso.
- Proteine raccolte al centro, veggy ad arco davanti e ai lati (due archi se sono tanti), pezzi più grandi e con forme diverse; quando si aggiunge un ingrediente gli altri scivolano al nuovo posto.
- Salsa come filo sottile che segue la curva della cupola: una salsa fa due passaggi incrociati, con più salse un filo per salsa.

## 1.8.5 – 14 dicembre 2026
- Differenza grafica tra le misure: nelle schede Piccolo, Medio e Grande una ciotolina che cresce; la ciotola della poké cambia grandezza (con un piccolo rimbalzo) quando si sceglie la misura.

## 1.8.4 – 14 dicembre 2026
- Ogni base della poké è una "collinetta" a sé: la seconda (e la terza) sale con la stessa identica animazione della prima, solo sulla sua parte di ciotola.
- Quando si toglie una base scende piano (0,75 secondi), poi le basi rimaste si allargano dolcemente.

## 1.8.3 – 14 dicembre 2026
- Corretto: prima di scegliere la base la ciotola risultava spostata in basso e copriva i pulsanti degli ingredienti.

## 1.8.2 – 14 dicembre 2026
- La ciotola segue lo scorrimento solo dopo aver scelto la base.
- La seconda base (e la terza) compare con la stessa animazione della prima: sale dal basso con il rimbalzo, ma solo nella sua parte di ciotola.

## 1.8.1 – 13 dicembre 2026
- Tornata la ciotola vista di lato (quella di prima), ma con la base divisa: per esempio metà riso sushi e metà riso venere.
- Mentre si scorrono gli ingredienti la ciotola resta agganciata in alto, con accanto il prezzo e il numero di ingredienti, come la scheda del cappuccino.

## 1.8 – 11 dicembre 2026
- Poké disegnata vista dall'alto e in ordine: ogni proteina e veggy nel suo spicchio attorno al bordo, salse a filo regolare e topping in cerchio al centro.
- Con più basi la ciotola si divide: per esempio metà riso sushi (bianco) e metà riso venere (nero).

## 1.7.5 – 11 dicembre 2026
- "Riordina": l'ultimo ordine viene ricordato appena si apre WhatsApp, non più solo dopo aver premuto "Sì, l'ho inviato". Il riquadro si nasconde se il carrello contiene già proprio quell'ordine, così non si raddoppia.

## 1.7.4 – 11 dicembre 2026
- Allergeni corretti: Manushi + pesce; Venerade + uova; Insaladario + uova; Salmon Lebon + soia; Ton Cruise + glutine e uova.

## 1.7.3 – 11 dicembre 2026
- Il Vellutonio è sostituito dalla Vellutata di patate e porri con Philadelphia e bacon (13,00 €). Allergeni: latte.

## 1.7.2 – 11 dicembre 2026
- Budino come prodotto a sé (1,50 €), non più tra le varianti dei cornetti.

## 1.7.1 – 11 dicembre 2026
- Cappuccino d'orzo e al ginseng di nuovo a 1,80 €.

## 1.7 – 11 dicembre 2026
- Cappuccino combinabile: latte (normale, senza lattosio +0,10 €, soia +0,10 €), formato (normale, XL +0,90 €) e sciroppo (+0,60 €), anche tutti insieme. Varianti base: classico 1,70 €, orzo e ginseng 1,90 € (corretto a 1,80 € nella 1.7.1), freddo 2,50 €.
- Latte senza lattosio o di soia (+0,10 €) anche su macchiato, macchiatone, latte macchiato e caffè e latte.
- Gestione: si possono segnare come esauriti anche latte di soia, senza lattosio, formato XL e i singoli sciroppi.
- Corretto un errore che poteva bloccare la scelta degli ingredienti della poké dopo aver aperto un prodotto con scelte.

## 1.6 – 11 dicembre 2026
- Colazione: focaccine, mini panini, toast e croissant salato diventano prodotti separati (niente più scelta della variante).
- Prezzi: toast 4,00 €, fetta di torta 3,00 €, tè e tisane 3,00 €, Specialty Coffee 2,50 €, latte macchiato 2,00 €, cappuccino classico 1,70 €.
- Cornetti e pezzi dolci, solo formato grande: vuoto 1,20 €, ripieno 1,30 €, vegano 1,50 €, pain au chocolat 1,60 €, treccia 1,50 €, budino 1,50 €. Tolti i mignon.
- Pancake: nuova variante con frutta (+1,50 €).

## 1.5 – 10 dicembre 2026
- Pagina gestione: "Ricorda questo tablet per un anno". Il PIN non viene salvato: il tablet tiene un pass firmato dal server, che scade dopo un anno o subito se il PIN cambia. "Esci e dimentica questo tablet" lo cancella.

## 1.4 – 10 dicembre 2026
- Messaggio WhatsApp aperto con api.whatsapp.com invece di wa.me: da computer le emoji arrivavano come "?".

## 1.3 – 10 dicembre 2026
- Messaggio WhatsApp: ogni ingrediente della poké su una riga con il suo puntino (•).
- Sito online su Cloudflare: app-blend.michebazza.workers.dev; archivio esauriti collegato.

## 1.2 – 10 dicembre 2026
- Passaggio a Cloudflare: pagine in `public/`, server in `worker/`, configurazione in `wrangler.jsonc`.
- Server riscritto con le funzioni standard del web (Web Crypto); stessi controlli di sicurezza.
- Esauriti nell'archivio KV di Cloudflare; limiti di richieste con il limitatore di Cloudflare.
- Tutte le prove ripetute: 49 attacchi ai pagamenti e 26 alla gestione respinti, funzionamento invariato.

## 1.1 – 9 dicembre 2026
- Messaggio WhatsApp: ingredienti della poké nell'ordine BASI, VEGGY, PROTEINE, CONDIMENTI, SALSE, TOPPING (solo nel messaggio; nell'app l'ordine resta com'era).

## 1.0 – 9 dicembre 2026
- Allergeni di ogni prodotto dal menu del locale, con vegano, vegetariano, piccante e "può essere surgelato".
- Filtri del menu: vegetariano, vegano, senza glutine, senza latte.
- "Riordina" l'ultimo ordine (solo i prodotti, 90 giorni).
- Prodotti esauriti con un tocco dalla pagina gestione.html (PIN su Netlify).
- Sezione "Dove siamo" e anteprima del link condiviso.
- Messaggio WhatsApp: ingredienti della poké uno per riga sotto BASI, PROTEINE, VEGGY, SALSE, TOPPING, CONDIMENTI.
- Testo sempre bianco sui pulsanti verdi; sezione toccata sempre verde.
- Tolto il tema scuro; animazioni di aggiunta al carrello più fluide.
- Ciotola che si riempie, prodotti che volano nel carrello, schermata di benvenuto istantanea con caricamento vero.
- Controllo di sicurezza completo (pagamenti, gestione, protezioni del browser).
