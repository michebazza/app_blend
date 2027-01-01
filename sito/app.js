"use strict";

(() => {
  // Indirizzo ufficiale del sito. Chi apre il vecchio indirizzo (app-blend.michebazza.workers.dev) viene portato
  // sulla stessa pagina del nuovo. Non durante un pagamento online in corso: quei dati restano sul vecchio indirizzo.
  // Le anteprime di prova (altri indirizzi workers.dev) non vengono toccate.
  if (location.hostname === "app-blend.michebazza.workers.dev") {
    let paying = /[?&]pagato=/.test(location.search);
    try { paying = paying || !!localStorage.getItem("blend-pagamento-v2"); } catch (e) { /* niente */ }
    if (!paying) { location.replace("https://blend.nologohub.com" + location.pathname + location.search + location.hash); return; }
  }

  // Numero di versione del sito: si aumenta a ogni consegna (e si descrive in VERSIONI.md)
  const APP_VERSION = "1.19";

  // Ogni pagina usa il codice della sua versione (app-<versione>.js, vedi strumenti/pubblica.mjs). Questo stesso codice
  // risponde anche ad app.js, per le pagine salvate sui telefoni prima della 1.16.2: se la pagina è di un'altra versione si
  // butta la copia salvata, si riscarica tutto e si riapre. Un solo tentativo al minuto, per non girare a vuoto.
  function repair() {
    const KEY = "blend-riparazione";
    try {
      if (Date.now() - (Number(sessionStorage.getItem(KEY)) || 0) < 60000) return false;
      sessionStorage.setItem(KEY, String(Date.now()));
    } catch (e) { return false; }
    (async () => {
      try { for (const k of await caches.keys()) await caches.delete(k); } catch (e) { /* niente copia salvata */ }
      await Promise.all(["./", "index.html"].map(u => fetch(u, { cache: "reload" }).catch(() => null)));
      location.reload();
    })();
    return true;
  }
  if (document.documentElement.dataset.v !== APP_VERSION && repair()) return;

  // ===================================================================
  //  CONFIGURAZIONE — da compilare e verificare a cura del locale
  // ===================================================================
  const CONFIG = {
    whatsappNumber: "393289429747",   // solo cifre, con prefisso 39
    deliveryFee: 2.50,                // costo consegna sull'intero ordine
    eatInFeePerPoke: 1.00,            // supplemento per ogni poké consumata al tavolo
    // "Sono al Piccinino": il cliente ordina dal tavolo del Piccinino. Dopo l'ordine al Blend il sito gli fa mandare
    // un secondo messaggio, breve, al Piccinino. Senza numero la scelta non compare. Si accende e si spegne in Gestione.
    piccininoNumber: "",              // WhatsApp del Piccinino: solo cifre, con prefisso 39
    piccininoFee: 2.00,               // supplemento sull'intero ordine
    deliveryMinOrder: 0,              // ordine minimo per la consegna (0 = nessun minimo)
    deliveryZones: [],                // es. ["Marina di Pisa", "Tirrenia"]; vuoto = nessun elenco
    premiumCountsInLimit: true,       // true = avocado/mango contano anche nel limite dei veggy
    cartMaxAgeHours: 12,              // dopo quante ore il carrello salvato sul telefono scade

    // Orari di apertura. 0 = domenica, 1 = lunedì … 6 = sabato.
    // Fasce "HH:MM" nello stesso giorno (non oltre la mezzanotte).
    // Gli orari qui sotto sono SOLO UN ESEMPIO: inserire quelli veri
    // e poi mettere enabled: true.
    hours: {
      enabled: false,
      week: {
        0: [["08:00", "15:00"]],
        1: [["07:30", "15:00"]],
        2: [["07:30", "15:00"]],
        3: [["07:30", "15:00"]],
        4: [["07:30", "15:00"]],
        5: [["07:30", "15:00"], ["18:30", "22:30"]],
        6: [["08:00", "15:00"], ["18:30", "22:30"]]
      }
    },

    // Metodi di pagamento accettati (si paga al ritiro, al tavolo o alla consegna).
    // DA VERIFICARE con il locale: togliere quelli che non si accettano.
    paymentMethods: [
      { id: "contanti", label: "Contanti", icon: "💶" },
      { id: "carta",    label: "Carta o bancomat", icon: "💳" },
      { id: "satispay", label: "Satispay", icon: "📱" }
    ],

    // Pagamento online con Banca Sella (Axerve): carta, Apple Pay, Google Pay.
    // Mettere enabled: true SOLO dopo aver inserito in Cloudflare (come Secret) le variabili
    // AXERVE_SHOP_LOGIN, AXERVE_API_KEY e AXERVE_ENV (vedi LEGGIMI.md).
    onlinePayment: {
      enabled: false,
      label: "Online: Apple Pay, Google Pay o carta",
      icon: "⚡"
    },

    // Dati obbligatori dell'attività (vanno mostrati nel sito).
    business: {
      name: "BLEND Marina di Pisa",
      company: "Michele Bazzarelli – BLEND Marina di Pisa",   // titolare (ditta individuale)
      address: "Via Maiorca 85A, 56128 Marina di Pisa (PI)",
      vat: "02464810502",       // partita IVA
      phone: "",
      email: "blendcafelab@gmail.com",     // usata anche per le richieste privacy
      instagram: ""  // nome del profilo senza @, es. "blend.marinadipisa" (facoltativo)
    }
  };

  const MODES = {
    asporto:   { label: "Lo porto via",  icon: "🛍️" },
    tavolo:    { label: "Lo mangio qui", icon: "🍽️" },
    domicilio: { label: "A domicilio",   icon: "🛵" },
    piccinino: { label: "Sono al Piccinino", icon: "📍", wa: "AL PICCININO" }
  };
  const PICCININO_READY = /^\d{8,15}$/.test(CONFIG.piccininoNumber);
  const PICCININO_ID = "modo|piccinino";      // interruttore nella pagina Gestione

  const EU_ALLERGENS = [
    "Cereali contenenti glutine", "Crostacei", "Uova", "Pesce", "Arachidi", "Soia",
    "Latte", "Frutta a guscio", "Sedano", "Senape", "Semi di sesamo",
    "Anidride solforosa e solfiti", "Lupini", "Molluschi"
  ];

  // ===================================================================
  //  POKÉ
  // ===================================================================
  const POKE_SIZES = {
    Piccolo: { price: 10, base: 1, protein: 1, veggy: 3, salsa: 1, topping: 1 },
    Medio:   { price: 12, base: 1, protein: 2, veggy: 4, salsa: 2, topping: 2 },
    Grande:  { price: 14, base: 1, protein: 3, veggy: 4, salsa: 2, topping: 3 }
  };

  const POKE_DATA = [
    { key: "base", label: "Le basi", waLabel: "Basi", extraCost: 0.50,
      items: ["Riso sushi", "Riso venere", "Cous cous", "Insalata"] },
    { key: "protein", label: "Le proteine", waLabel: "Proteine", extraCost: 1.00,
      items: ["Proteina del giorno", "Salmone crudo", "Tonno crudo", "Mozzarelline", "Feta",
              "Philadelphia", "Filetto di tonno sott'olio", "Pollo", "Uovo", "Hummus di ceci"] },
    { key: "veggy", label: "I veggy", waLabel: "Veggy", extraCost: 0.50,
      premium: { "Avocado": 0.50, "Mango": 0.50 },
      items: ["Pomodorini", "Ceci", "Edamame", "Mais", "Germogli di soia", "Carote",
              "Zucchine marinate", "Cetrioli", "Melanzane", "Olive nere", "Olive verdi",
              "Olive taggiasche", "Cipolla", "Cipolla caramellata", "Alghe", "Patate lesse",
              "Avocado", "Mango"] },
    { key: "topping", label: "I topping", waLabel: "Topping", extraCost: 0.50,
      items: ["Cipolla croccante", "Noci", "Granella di mandorle", "Granella di pistacchio",
              "Nocciole", "Semi di sesamo", "Semi di girasole", "Semi di zucca"] },
    { key: "salsa", label: "Le salse", waLabel: "Salse", extraCost: 0.50,
      items: ["Agrodolce piccante", "Maio - citronette", "Maio - vinaigrette", "Maionese",
              "Maionese piccante", "Maionese vegana", "Yogurt greco", "Teriyaki",
              "Salsa di soia", "Soia senza glutine"] },
    { key: "condimento", label: "I condimenti (gratuiti)", waLabel: "Condimenti", extraCost: 0, unlimited: true,
      items: ["Olio", "Sale", "Pepe", "Peperoncino", "Paprika", "Curcuma"] }
  ];

  // Ordine delle categorie nel riepilogo e nel messaggio WhatsApp
  const POKE_SUMMARY_ORDER = ["base", "protein", "veggy", "salsa", "topping", "condimento"];   // ordine nell'app (carrello)
  const POKE_WA_ORDER = ["base", "veggy", "protein", "condimento", "salsa", "topping"];        // ordine nel messaggio WhatsApp
  // Titoli dei gruppi nel messaggio WhatsApp (maiuscolo e grassetto, un ingrediente per riga)
  const POKE_WA_HEAD = { base: "BASI", protein: "PROTEINE", veggy: "VEGGY", salsa: "SALSE", topping: "TOPPING", condimento: "CONDIMENTI" };
  const CUTLERY = ["Posate", "Bacchette", "Nessuna"];   // "Nessuna" = pulsante "Niente, grazie"

  // ===================================================================
  //  MENU
  //  Le voci che si ripetono sono raccolte in un unico prodotto con "options"
  //  (ognuna col suo prezzo). "choose" = scelta obbligatoria allo stesso prezzo
  //  (gusto, sciroppo…). In "extras", ask: true = allergeni da chiedere. Sezioni "removable": si possono togliere ingredienti;
  //  "customAdd": si possono anche aggiungere ingredienti come nelle poké.
  //  Allergeni e indicazioni stanno più sotto, in MENU_INFO e seguenti.
  //  Foto (facoltativa): img: "nome.jpg", solo se il file è in public/.
  //  alcol: true mostra il bollino 18+ e chiede la conferma della maggiore età.
  // ===================================================================
  const MENU_SECTIONS = [
    { id: "poke-proposte", title: "🥣 Poké & Proposte", customAdd: true, removable: true, items: [
      { name: "Manushi", price: 13.00, desc: "Riso sushi, pomodorini, zucchine marinate, avocado, mango, Philadelphia, salmone crudo, salsa teriyaki, salsa di soia, granella di pistacchio, granella di mandorle." },
      { name: "Venerade", price: 13.00, desc: "Riso Venere, alghe, olive taggiasche, edamame, cipolla caramellata, tonno crudo, feta, proteina del giorno, salsa yogurt, maio-citronette, semi di sesamo, semi di zucca." },
      { name: "Elicous", price: 12.00, desc: "Cous cous, pomodorini, ceci, melanzane, carote, pollo, uovo, salsa agrodolce piccante, maio-vinaigrette, semi di girasole." },
      { name: "Insaladario", price: 12.00, desc: "Insalata, pomodorini, mais, carote, cipolla, uovo, filetto di tonno sott'olio, maio-vegana, salsa yogurt, cipolla croccante, semi di sesamo." },
      { name: "Vellutata di patate e porri", price: 13.00, desc: "Vellutata di patate e porri con Philadelphia e bacon.",
        ing: ["Vellutata di patate e porri", "Philadelphia", "Bacon"] }
    ]},
    { id: "burgers-toast", title: "🍔 Burgers & Toast", removable: true, items: [
      { name: "Salmon Lebon", price: 12.00, desc: "Pomodorini, zucchine marinate, avocado, salmone crudo, maio-piccante, teriyaki, semi di sesamo." },
      { name: "Ton Cruise", price: 12.00, desc: "Pomodorini, cipolle caramellate, avocado, tonno crudo, maio-citronette, salsa yogurt, semi di zucca." },
      { name: "Veg Pitt", price: 12.00, desc: "Burrata, pomodori secchi, insalatina, uova sode, maio vegana, pistacchio." },
      { name: "Chick Norris", price: 12.00, desc: "Insalata, pollo c.b.t., bacon croccante, maionese al pepe, mandorle tostate." },
      { name: "Tostone del Re Leone", price: 7.00, desc: "Toast con prosciutto cotto, fontina, uovo, patate lesse, maionese.",
        ing: ["Prosciutto cotto", "Fontina", "Uovo", "Patate lesse", "Maionese"] }
    ]},
    { id: "brunch", title: "🥑 Brunch", removable: true, items: [
      { name: "Club Sandwich", price: 12.00, desc: "Pollo c.b.t. con maio-citronette, pomodoro a fette, insalata iceberg, bacon croccante.",
        ing: ["Pollo c.b.t.", "Maio-citronette", "Pomodoro a fette", "Insalata iceberg", "Bacon croccante"] },
      { name: "Avocado Toast", price: 12.00, desc: "Salmone affumicato, Philadelphia, pomodorini, crema di avocado, maio-citronette." },
      { name: "Crostone", desc: "Su pane multicereali, in cinque versioni.", options: [
        { name: "Vegano", price: 7.00, desc: "Maio-vegana, hummus di ceci, germogli di soia, avocado." },
        { name: "Vegetariano", price: 7.00, desc: "Crema di pomodori secchi, crema di avocado, uovo fritto." },
        { name: "Francese", price: 8.00, desc: "Maionese francese, radicchio, bacon, brie." },
        { name: "Alici", price: 8.00, desc: "Burrata, pomodorini, alici." },
        { name: "Salmone", price: 9.00, desc: "Philadelphia, pomodorini, salmone fresco, avocado." }
      ]},
      { name: "Uova e bacon", desc: "Due uova con bacon croccante e pane.", options: [
        { name: "Strapazzate (scrambled)", price: 6.00, desc: "Due uova strapazzate con bacon croccante e due fette di pane." },
        { name: "Fritte", price: 6.00, desc: "Due uova fritte con bacon croccante e pane." }
      ]}
    ]},
    { id: "colazione-dolci", title: "🥐 Colazione & Dolci", items: [
      { name: "Focaccine mignon", price: 2.50, desc: "Focaccine mignon, per una colazione o una pausa salata." },
      { name: "Mini panini colorati", price: 3.00, desc: "Panini colorati farciti." },
      { name: "Toast classico", price: 4.00, desc: "Toast classico caldo." },
      { name: "Croissant salato", price: 4.00, desc: "Cornetto salato farcito." },
      { name: "Cornetti e pezzi dolci", desc: "Pasticceria da colazione, formato grande.", options: [
        { name: "Vuoto", price: 1.20 },
        { name: "Ripieno", price: 1.30 },
        { name: "Vegano", price: 1.50 },
        { name: "Pain au chocolat", price: 1.60 },
        { name: "Treccia", price: 1.50 }
      ]},
      { name: "Budino", price: 1.50, desc: "Budino da pasticceria." },
      { name: "Muffin", desc: "Classico o mini, scegli il gusto.", options: [
        { name: "Mini muffin", price: 2.00, choose: { label: "Gusto", values: ["Red Velvet", "Cioccolato", "Mirtilli", "Albicocca", "Pistacchio"] } },
        { name: "Muffin", price: 3.00, choose: { label: "Gusto", values: ["Pistacchio", "Mirtilli", "Red Velvet", "Cioccolato cuore bianco", "3 Cioccolati"] } }
      ]},
      { name: "Pasticciotto pugliese", price: 3.00, desc: "Scegli il ripieno.", choose: { label: "Ripieno", values: ["Crema", "Ricotta e cioccolato"] } },
      { name: "Pancake (1 pz)", desc: "Classico o con frutta, scegli la farcitura.", options: [
        { name: "Classico", price: 2.00, choose: { label: "Farcitura", values: ["Nutella", "Sciroppo d'acero", "Miele", "Marmellata frutti di bosco", "Marmellata albicocche"] } },
        { name: "Con frutta", price: 3.50, desc: "Con frutta fresca (+1,50 €).", choose: { label: "Farcitura", values: ["Nutella", "Sciroppo d'acero", "Miele", "Marmellata frutti di bosco", "Marmellata albicocche"] } }
      ]},
      { name: "Fetta di torta del giorno", price: 3.00, desc: "Torta artigianale del giorno." }
    ]},
    { id: "caffetteria", title: "☕ Caffetteria & Specialty", items: [
      { name: "Caffè", desc: "Espresso Pasticceri e le sue varianti.", options: [
        { name: "Espresso Pasticceri", price: 1.30, desc: "Note di nocciola, lime e cioccolato al latte." },
        { name: "Decaffeinato", price: 1.30, desc: "Decaffeinato ad acqua, gusto dolce e delicato." },
        { name: "Macchiato", price: 1.30, desc: "Espresso con crema di latte Bio.", extras: [{ label: "Latte", values: [{ name: "Normale", add: 0 }, { name: "Senza lattosio", add: 0.10 }, { name: "Di soia", add: 0.10, swap: ["L", "S"] }] }] },
        { name: "Macchiatone", price: 1.40, desc: "Espresso e latte montato in tazza da cappuccino.", extras: [{ label: "Latte", values: [{ name: "Normale", add: 0 }, { name: "Senza lattosio", add: 0.10 }, { name: "Di soia", add: 0.10, swap: ["L", "S"] }] }] },
        { name: "Corretto", price: 1.70, desc: "Specifica il liquore nelle note.", alcol: true },
        { name: "Americano", price: 2.50, desc: "Double shot espresso allungato con acqua calda." }
      ]},
      { name: "Cappuccino", desc: "Espresso 100% arabica e latte biologico Maremma. Scegli latte, formato e sciroppo: si possono combinare.",
        extras: [
          { label: "Latte", values: [{ name: "Normale", add: 0 }, { name: "Senza lattosio", add: 0.10 }, { name: "Di soia", add: 0.10, swap: ["L", "S"] }] },
          { label: "Formato", values: [{ name: "Normale", add: 0 }, { name: "XL", add: 0.90 }] },
          { label: "Sciroppo", ask: true, values: [{ name: "Nessuno", add: 0 }, { name: "Panettone", add: 0.60 }, { name: "Cioccolato bianco", add: 0.60 }, { name: "Burro di arachidi", add: 0.60 }, { name: "Vaniglia", add: 0.60 }, { name: "Cookie al cioccolato", add: 0.60 }, { name: "Pumpkin spice", add: 0.60 }, { name: "Acero", add: 0.60 }, { name: "Cannella", add: 0.60 }, { name: "Caramello", add: 0.60 }, { name: "Caramello salato", add: 0.60 }, { name: "Macaron", add: 0.60 }, { name: "Nocciola", add: 0.60 }] }
        ],
        options: [
        { name: "Classico", price: 1.70 },
        { name: "D'orzo", price: 1.80 },
        { name: "Al ginseng", price: 1.80 },
        { name: "Freddo", price: 2.50, desc: "Caffè freddo con crema di latte montato a freddo." }
      ]},
      { name: "Latte e caffè", desc: "Per chi lo vuole più lungo.", options: [
        { name: "Latte macchiato", price: 2.00, desc: "250ml di latte montato ed espresso.", extras: [{ label: "Latte", values: [{ name: "Normale", add: 0 }, { name: "Senza lattosio", add: 0.10 }, { name: "Di soia", add: 0.10, swap: ["L", "S"] }] }] },
        { name: "Caffè e latte", price: 1.80, desc: "Espresso con latte fresco intero Bio.", extras: [{ label: "Latte", values: [{ name: "Normale", add: 0 }, { name: "Senza lattosio", add: 0.10 }, { name: "Di soia", add: 0.10, swap: ["L", "S"] }] }] },
        { name: "Marocchino", price: 2.50, desc: "Cioccolata calda, espresso, latte e cacao." }
      ]},
      { name: "Specialty", desc: "Caffè speciali e caffè freddi.", options: [
        { name: "Specialty Coffee", price: 2.50, desc: "Il nostro specialty della settimana, 100% arabica." },
        { name: "Cold Brew", price: 3.00, desc: "Caffè estratto a freddo, lento e delicato." },
        { name: "Caffè shakerato", price: 3.00, desc: "Espresso freddo shakerato con ghiaccio." },
        { name: "Flat White", price: 4.00, desc: "Doppio espresso con microschiuma fine." },
        { name: "Caffè Filtro", price: 4.00, desc: "Ottenuto per percolazione." },
        { name: "White Kiss", price: 4.00, desc: "Doppio espresso, latte di mandorla alla nocciola, panna e cacao." }
      ]},
      { name: "Latte colorati", desc: "Bevande calde senza caffè, molte vegane.", options: [
        { name: "Green Matcha Latte", price: 4.00, desc: "Tè verde giapponese matcha e latte (Vegan)." },
        { name: "Beetroot Cacao Latte", price: 4.00, desc: "Barbabietola rossa e cacao (Vegan)." },
        { name: "Golden Turmeric Latte", price: 4.00, desc: "Curcuma e spezie (Vegan)." },
        { name: "Ube Latte", price: 4.00, desc: "Latte viola cremoso con patata dolce ube." },
        { name: "Acai Latte", price: 4.00, desc: "Latte viola fruttato all'açai." },
        { name: "Ciocco-Matcha 75", price: 4.00, desc: "Cioccolata calda con panna vegetale al matcha." }
      ]},
      { name: "Cioccolata", desc: "Calda, densa, anche bianca.", options: [
        { name: "Calda", price: 3.00, desc: "Classica cioccolata calda." },
        { name: "Calda con panna", price: 3.50, desc: "Cioccolata calda con aggiunta di panna." },
        { name: "Bianca", price: 3.00, desc: "Cioccolata calda bianca." }
      ]},
      { name: "Orzo e ginseng", desc: "In tazzina.", options: [
        { name: "Orzo", price: 1.50, desc: "Infusione di orzo tostato." },
        { name: "Ginseng", price: 1.50, desc: "Gusto dolce e vellutato." }
      ]},
      { name: "Tè caldo o tisana", price: 3.00, desc: "Selezione di tè e tisane." },
      { name: "Ponce", desc: "Preparato artigianale pisano.", alcol: true, options: [
        { name: "Chiaro", price: 3.00 },
        { name: "Scuro", price: 3.50 }
      ]}
    ]},
    { id: "bibite-birre", title: "🍺 Bibite & Birre", items: [
      { name: "Acqua", price: 1.00, desc: "Bottiglietta da 50 cl.", choose: { label: "Tipo", values: ["Naturale", "Frizzante"] } },
      { name: "Fuze Tea", price: 3.00, desc: "Tè freddo.", choose: { label: "Gusto", values: ["Limone e Lemongrass", "Pesca e Rosa"] } },
      { name: "Succhi", desc: "Classici o biologici.", options: [
        { name: "Classici", price: 3.00, choose: { label: "Gusto", values: ["Albicocca", "ACE", "Arancia", "Pesca", "Ananas"] } },
        { name: "Bio Abetone", price: 4.00, desc: "Nettare biologico.", choose: { label: "Gusto", values: ["Mela", "Mirtilli Neri Selvatici", "Frutti di Bosco"] } }
      ]},
      { name: "Bibite Acheo", price: 3.50, desc: "Bibite artigianali.", choose: { label: "Gusto", values: ["Mandarino verde", "Aranciata rossa", "Limonata", "Melograno", "Bergamotto", "Gazzosa", "Cedrata", "Chinotto"] } },
      { name: "Birre", desc: "In bottiglia.", alcol: true, options: [
        { name: "Messina Cristalli di Sale 33cl", price: 4.00, desc: "Con cristalli di sale di Sicilia." },
        { name: "Blanc 33cl", price: 4.00, desc: "Blanche fresca e leggermente speziata." },
        { name: "Hell 33cl", price: 4.00, desc: "Birra chiara bavarese, bassa fermentazione." },
        { name: "Kühbacher Red 33cl", price: 5.00, desc: "Birra rossa doppelbock." },
        { name: "Kühbacher Weizen Hell 50cl", price: 6.00, desc: "Weizen speziata e fruttata." }
      ]},
      { name: "Birre artigianali", desc: "Del territorio.", alcol: true, options: [
        { name: "Wombat", price: 6.00, desc: "India Pale Ale (5,5% vol), note di pompelmo rosa." },
        { name: "Sunnytrail", price: 6.00, desc: "Session Pale Ale (4,0% vol), agrumi e frutti tropicali." },
        { name: "Gorgona", price: 6.00, desc: "Chiara Strong Ale (7,0% vol), fruttata e fine erbaceo." }
      ]}
    ]}
  ];


  // ===================================================================
  //  ALLERGENI E INDICAZIONI (dal menu del locale)
  //  Sigle: G glutine · L latte · F frutta a guscio · U uova · P pesce · A arachidi ·
  //  S soia · C crostacei · SE sedano · SN senape · SS sesamo · SO solfiti · LU lupini · M molluschi
  //  Chiave: "Piatto", "Piatto|Variante" oppure "Piatto::Scelta". Testo vuoto = nessuno dei 14 allergeni.
  //  Un "?" in fondo = elenco NON completo: ci sono solo gli allergeni evidenti dagli ingredienti, perché il menu del locale non
  //  dà l'elenco o la ricetta è cambiata. Il sito aggiunge "può contenerne altri: chiedi al personale" e i filtri "Senza…" non
  //  lo propongono. Quando il locale conferma l'elenco completo si corregge la riga e si toglie il "?".
  //  Un piatto che qui non compare mostra solo "chiedi al personale".
  // ===================================================================
  const AL = { G: "Cereali contenenti glutine", L: "Latte", F: "Frutta a guscio", U: "Uova", P: "Pesce", A: "Arachidi",
    S: "Soia", C: "Crostacei", SE: "Sedano", SN: "Senape", SS: "Semi di sesamo", SO: "Anidride solforosa e solfiti",
    LU: "Lupini", M: "Molluschi" };
  const AL_SHORT = { "Cereali contenenti glutine": "Glutine", "Semi di sesamo": "Sesamo", "Anidride solforosa e solfiti": "Solfiti" };
  const MENU_INFO = {
    "Manushi": "G L F P S C SO M",
    "Venerade": "G L F U P S C SE SN SS M",
    "Elicous": "G F U P S SN SS SO",
    "Insaladario": "G L U P S SE SN SS",
    "Vellutata di patate e porri": "L ?",
    "Salmon Lebon": "G U P S SN SS",
    "Ton Cruise": "G L F U P A S ?",                       // nel menu del locale ha un'altra ricetta (salsa di soia al posto della maio-citronette)
    "Veg Pitt": "G L F U ?", "Chick Norris": "G F U ?", "Tostone del Re Leone": "G L U ?",
    "Club Sandwich": "G U ?", "Avocado Toast": "G L U P ?",
    "Crostone|Vegano": "G S SS ?", "Crostone|Vegetariano": "G U ?", "Crostone|Francese": "G L U ?",
    "Crostone|Alici": "G L P ?", "Crostone|Salmone": "G L P ?",
    "Uova e bacon": "G U ?",
    "Focaccine mignon": "G L F U A S SE SN SS LU",
    "Mini panini colorati": "G L F U P S SN SS",
    "Toast classico": "G L",
    "Croissant salato": "G L U P",
    "Cornetti e pezzi dolci": "G L F U A S SE SN SS SO LU",
    "Cornetti e pezzi dolci|Vegano": "G F A S SE SN SS SO LU ?",   // senza latte e uova tra gli ingredienti, ma le tracce sono da confermare
    "Budino": "G L F U A S SE SN SS SO LU",
    "Muffin": "G L F U",
    "Pasticciotto pugliese::Crema": "G L F U A S SS LU",
    "Pasticciotto pugliese::Ricotta e cioccolato": "G L F U A S SN SS",
    "Pancake (1 pz)": "G L U", "Pancake (1 pz)::Nutella": "G L F U S",
    "Fetta di torta del giorno": "G L F U A",
    "Caffè|Espresso Pasticceri": "", "Caffè|Decaffeinato": "", "Caffè|Macchiato": "L", "Caffè|Macchiatone": "L",
    "Caffè|Corretto": "?", "Caffè|Americano": "",           // corretto: dipende dal liquore scelto
    "Cappuccino|Classico": "L", "Cappuccino|Freddo": "L",
    "Cappuccino|D'orzo": "G L U S", "Cappuccino|Al ginseng": "G L U S",
    "Latte e caffè|Latte macchiato": "L", "Latte e caffè|Caffè e latte": "L", "Latte e caffè|Marocchino": "G L F U",
    "Specialty|Caffè shakerato": "", "Specialty|Flat White": "L", "Specialty|White Kiss": "L F ?",
    // vegani: dipende dal latte vegetale usato (soia, avena, mandorla…)
    "Latte colorati|Green Matcha Latte": "?", "Latte colorati|Beetroot Cacao Latte": "?", "Latte colorati|Golden Turmeric Latte": "?",
    "Latte colorati|Ube Latte": "L ?", "Latte colorati|Acai Latte": "L ?",
    "Cioccolata|Calda con panna": "L ?", "Cioccolata|Bianca": "L ?",
    "Orzo e ginseng|Orzo": "G L", "Orzo e ginseng|Ginseng": "G L F U",
    "Tè caldo o tisana": "",
    "Ponce": "",
    "Acqua": "", "Fuze Tea": "", "Succhi": "", "Bibite Acheo": "",
    "Birre": "G", "Birre artigianali": "G"
  };
  // Ingredienti che si possono aggiungere a un piatto, con le stesse sigle: si sommano agli allergeni del piatto.
  // Chi qui non compare (proteina del giorno, salse pronte, verdure condite…) vale come "?".
  const ADD_INFO = {
    "Salmone crudo": "P", "Tonno crudo": "P", "Filetto di tonno sott'olio": "P", "Mozzarelline": "L", "Feta": "L", "Philadelphia": "L",
    "Uovo": "U", "Hummus di ceci": "SS ?",
    "Pomodorini": "", "Ceci": "", "Edamame": "S", "Mais": "", "Germogli di soia": "S", "Carote": "", "Cetrioli": "", "Olive nere": "",
    "Olive verdi": "", "Olive taggiasche": "", "Cipolla": "", "Patate lesse": "", "Avocado": "", "Mango": "",
    "Cipolla croccante": "G ?", "Noci": "F", "Granella di mandorle": "F", "Granella di pistacchio": "F", "Nocciole": "F",
    "Semi di sesamo": "SS", "Semi di girasole": "", "Semi di zucca": "",
    "Maio - citronette": "U ?", "Maio - vinaigrette": "U ?", "Maionese": "U ?", "Maionese piccante": "U ?", "Yogurt greco": "L ?",
    "Teriyaki": "G S ?", "Salsa di soia": "G S", "Soia senza glutine": "S",
    "Olio": "", "Sale": "", "Pepe": "", "Peperoncino": "", "Paprika": "", "Curcuma": ""
  };
  const SURGELATI = new Set(["Venerade", "Mini panini colorati", "Croissant salato", "Cornetti e pezzi dolci", "Budino",
    "Muffin", "Pasticciotto pugliese", "Pancake (1 pz)"]);
  const PICCANTI = new Set(["Elicous", "Salmon Lebon"]);
  const DIETA = {
    "Latte colorati|Green Matcha Latte": "vegano", "Latte colorati|Beetroot Cacao Latte": "vegano",
    "Latte colorati|Golden Turmeric Latte": "vegano", "Crostone|Vegano": "vegano",
    "Cornetti e pezzi dolci|Vegano": "vegano",
    "Crostone|Vegetariano": "vegetariano",
    "Caffè|Macchiato": "vegetariano", "Caffè|Macchiatone": "vegetariano", "Cappuccino|Classico": "vegetariano",
    "Cappuccino|D'orzo": "vegetariano", "Cappuccino|Al ginseng": "vegetariano", "Specialty|Flat White": "vegetariano",
    "Specialty|Caffè shakerato": "vegetariano", "Latte e caffè|Latte macchiato": "vegetariano",
    "Latte e caffè|Caffè e latte": "vegetariano", "Latte e caffè|Marocchino": "vegetariano",
    "Orzo e ginseng|Orzo": "vegetariano", "Orzo e ginseng|Ginseng": "vegetariano"
  };

  // ===================================================================
  //  STRUMENTI
  // ===================================================================
  const $ = (id) => document.getElementById(id);
  const round2 = (n) => Math.round(n * 100) / 100;
  const eur = (n) => "€ " + round2(n).toFixed(2).replace(".", ",");
  const MAX_QTY = 50;
  const MAX_TOTAL_QTY = 100;   // pezzi in tutto per ordine (lo stesso limite del server)

  // Link e immagini: solo https, telefono, email o file del sito stesso (mai javascript: o data:).
  // L'indirizzo lo interpreta il browser stesso, così nessun trucco di scrittura passa il controllo.
  function safeUrl(v) {
    let u;
    try { u = new URL(String(v), document.baseURI); } catch (e) { return false; }
    if (u.protocol === "https:" || u.protocol === "tel:" || u.protocol === "mailto:") return true;
    return u.protocol === location.protocol && u.host === location.host && /^(https?|file):$/.test(u.protocol);
  }
  const hasOwn = (obj, key) => typeof key === "string" && Object.prototype.hasOwnProperty.call(obj, key);

  // ===================================================================
  //  LINGUE
  //  I testi nascono in italiano. Se il telefono è in un'altra lingua si legge lingue/<codice>.json, che
  //  abbina a ogni testo italiano la sua traduzione; un testo senza traduzione resta in italiano.
  //  Carrello, messaggio WhatsApp e scontrino usano SEMPRE i nomi italiani: li leggono in cucina.
  //  La lingua la riconosce il piccolo script all'inizio di index.html. Testi: cartella "traduzioni".
  // ===================================================================
  const LINGUE = { it: "Italiano", en: "English", fr: "Français", de: "Deutsch", es: "Español" };
  const LINGUE_IT = { en: "Inglese", fr: "Francese", de: "Tedesco", es: "Spagnolo" };   // per il messaggio al locale
  const LINGUA_KEY = "blend-lingua";
  let LANG = "it", DICT = null;
  // Icona o "+" davanti e asterisco in fondo restano come sono: si traduce solo il testo in mezzo
  const TR_PARTS = /^(\s*(?:(?:\p{Extended_Pictographic}[\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]*)+\s+|\+\s+)?)([\s\S]*?)(\s*\*?\s*)$/u;
  function tr(text, vars) {
    let out = String(text);
    if (DICT) {
      if (hasOwn(DICT, out)) out = DICT[out];
      else {
        const m = TR_PARTS.exec(out);
        if (m && m[2] && hasOwn(DICT, m[2])) out = m[1] + DICT[m[2]] + m[3];
        else if (window.blendMancanti && /\p{L}{2}/u.test(out)) window.blendMancanti.add(out);   // solo per le prove
      }
    }
    return vars ? out.replace(/\{(\w+)\}/g, (all, k) => hasOwn(vars, k) ? String(vars[k]) : all) : out;
  }
  // Etichetta di una scelta (es. "Ripieno"): può avere una traduzione diversa dalla voce con lo stesso nome
  const trLabel = (label) => DICT && hasOwn(DICT, "#" + label) ? DICT["#" + label] : tr(label);
  const low = (x) => LANG === "de" ? x : x.toLowerCase();      // in tedesco i nomi restano maiuscoli

  // Testi scritti in index.html
  function translatePage() {
    if (!DICT) return;
    document.title = tr(document.title);
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => n.data.trim() && !n.parentElement.closest("script, style, noscript, #splash") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
    });
    const nodes = [];
    while (walk.nextNode()) nodes.push(walk.currentNode);
    nodes.forEach(n => {
      const core = n.data.trim().replace(/\s+/g, " ");
      const out = tr(core);
      if (out !== core) n.data = n.data.match(/^\s*/)[0] + out + n.data.match(/\s*$/)[0];
    });
    document.querySelectorAll("[placeholder], [aria-label], [title], [alt]").forEach(el => {
      ["placeholder", "aria-label", "title", "alt"].forEach(a => { if (el.getAttribute(a)) el.setAttribute(a, tr(el.getAttribute(a))); });
    });
  }

  function setupLanguage() {
    const sel = $("langSelect");
    if (!sel) return;
    sel.replaceChildren(...Object.entries(LINGUE).map(([code, name]) => h("option", { value: code, lang: code, selected: code === LANG, text: name })));
    sel.value = LANG;
    $("langCode").textContent = LANG.toUpperCase();
    sel.addEventListener("change", () => {
      if (!hasOwn(LINGUE, sel.value) || sel.value === LANG) return;
      try { localStorage.setItem(LINGUA_KEY, sel.value); } catch (e) { /* senza memoria vale la lingua del telefono */ }
      saveState();                         // il carrello resta
      location.reload();
    });
  }

  // Crea elementi senza mai usare innerHTML: niente codice iniettabile.
  const TR_ATTRS = new Set(["aria-label", "title", "alt", "placeholder"]);
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === "class") el.className = v;
        else if (k === "text") el.textContent = tr(v);
        else if (k === "dataset") Object.assign(el.dataset, v);
        else if (k.startsWith("on")) { if (typeof v === "function") el.addEventListener(k.slice(2), v); }  // mai testo come comando
        else if ((k === "href" || k === "src") && !safeUrl(v)) continue;                                // niente javascript: o data:
        else if (TR_ATTRS.has(k)) el.setAttribute(k, tr(v));
        else el.setAttribute(k, v === true ? "" : String(v));
      }
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      el.append(kid instanceof Node ? kid : tr(kid));
    }
    return el;
  }

  // Ripulisce il testo scritto dal cliente prima di metterlo nel messaggio
  function clean(s, max) {
    return String(s || "")
      .normalize("NFC")
      .replace(/[\u0000-\u001F\u007F-\u009F]/g, " ")
      .replace(/[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, "")   // invisibili e inversione del testo
      .replace(/[*_~`<>]/g, "")                                                       // formattazione WhatsApp e tag
      .replace(/[✅💰🧾💳🛵🍽📦👤📍🕒📝⚠🔞🥗🔔🪑📅🌍•\uFE0F]/gu, "")                      // icone delle righe ufficiali del messaggio
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max)
      .replace(/\p{Cs}/gu, "");                                                       // mezza emoji rimasta dal taglio
  }

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Fa ripartire un'animazione. Quelle dello stesso tocco si preparano insieme: la pagina si ricalcola una volta sola.
  let replays = [];
  function replayAnimation(el, cls) {
    if (!el || reduceMotion) return;
    el.classList.remove(cls);
    if (!replays.length) requestAnimationFrame(() => {
      const list = replays;
      replays = [];
      void document.body.offsetWidth;
      list.forEach(([e, c]) => e.classList.add(c));
    });
    replays.push([el, cls]);
  }

  // Avviso rapido in alto. Con una finestra aperta entra dentro di lei, altrimenti resterebbe dietro, oscurato.
  // I testi lunghi restano di più.
  let toastTimer = null;
  function showToast(msg) {
    const t = $("toast"), text = tr(msg);
    const host = [...document.querySelectorAll("dialog[open]:not(.closing)")].pop() || document.body;
    if (t.parentNode !== host) host.append(t);
    t.textContent = text;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), Math.min(7000, Math.max(2000, 800 + text.length * 50)));
  }

  // Indice del menu per ritrovare i piatti (anche dal carrello salvato)
  const MENU_INDEX = new Map();
  MENU_SECTIONS.forEach(sec => sec.items.forEach(item => MENU_INDEX.set(sec.id + "|" + item.name, item)));
  const findMenuItem = (secId, name) => MENU_INDEX.get(secId + "|" + name);
  const findSection = (secId) => MENU_SECTIONS.find(s => s.id === secId);

  // Ingredienti di un piatto (dall'elenco "ing" o dalla descrizione)
  const capitalize = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  function dishIngredients(item) {
    if (Array.isArray(item.ing)) return item.ing;
    if (!item.desc || !item.desc.includes(",")) return null;
    return item.desc.replace(/\.\s*$/, "").split(/,\s*/).map(x => capitalize(x.trim())).filter(Boolean);
  }

  // Aggiunte possibili sulle proposte poké: stessi prezzi degli extra del "Crea il tuo Blend"
  const ADDITION_GROUPS = POKE_DATA.filter(g => g.key !== "base");
  const ADDITION_COST = new Map(), ADDITION_GROUP = new Map();
  ADDITION_GROUPS.forEach(g => g.items.forEach(i => {
    ADDITION_COST.set(i, round2(g.extraCost + ((g.premium && g.premium[i]) || 0)));
    ADDITION_GROUP.set(i, g.key);
  }));
  const additionCost = (name) => ADDITION_COST.get(name) || 0;

  // ===================================================================
  //  STATO
  // ===================================================================
  const emptySelection = () => Object.fromEntries(POKE_DATA.map(g => [g.key, []]));

  const state = {
    mode: "asporto",
    poke: { size: "Medio", cutlery: "Posate", selected: emptySelection() },
    cart: []
  };

  // ----- Salvataggio del carrello sul telefono -----
  const STORE_KEY = "blend-ordine-v3";
  let savedAt = 0;                       // ultimo salvataggio fatto o letto da questa pagina

  function saveState() {
    const now = Date.now();
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ savedAt: now, mode: state.mode, cart: state.cart }));
      savedAt = now;
    } catch (e) { /* archivio pieno o non disponibile: si continua senza salvare */ }
  }

  function clearSaved() {
    try { localStorage.removeItem(STORE_KEY); savedAt = 0; } catch (e) { /* niente da fare */ }
  }

  // Il sito può essere aperto due volte (es. il QR inquadrato di nuovo): tornando su una pagina vale il carrello salvato
  // per ultimo, così non si rimanda un ordine già inviato dall'altra
  function syncCart() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(STORE_KEY) || "null"); } catch (e) { return; }
    if ((d && typeof d.savedAt === "number" ? d.savedAt : 0) === savedAt) return;
    state.cart = [];
    savedAt = 0;
    loadState();
    lastItems = undefined;
    setMode(state.mode);
  }

  function validQty(q) { return Number.isInteger(q) && q >= 1 && q <= MAX_QTY; }

  // Accetta solo voci del carrello che corrispondono al menu attuale
  function normalizeCartItem(it) {
    if (!it || typeof it !== "object" || !validQty(it.qty)) return null;
    if (it.type === "menu") {
      if (typeof it.sec !== "string" || typeof it.name !== "string") return null;
      const item = findMenuItem(it.sec, it.name);
      if (!item) return null;
      const sec = findSection(it.sec);
      const option = typeof it.option === "string" ? it.option : "";
      const opt = optionOf(item, option);
      if (item.options ? !opt : option !== "") return null;
      const spec = choiceSpec(item, opt);
      const choice = typeof it.choice === "string" ? it.choice : "";
      if (spec ? !spec.values.includes(choice) : choice !== "") return null;
      const ings = ingredientsOf(sec, item, opt) || [];
      const removed = (Array.isArray(it.removed) ? it.removed : []).filter((x, i, a) => ings.includes(x) && a.indexOf(x) === i);
      const added = (sec && sec.customAdd && Array.isArray(it.added) ? it.added : []).filter((x, i, a) => ADDITION_COST.has(x) && a.indexOf(x) === i);
      const extras = extrasNorm(extrasSpec(item, opt), it.extras);
      if (!extras) return null;
      return { type: "menu", id: menuItemId(it.sec, it.name, option, choice, removed, added, extras), sec: it.sec, name: it.name, option, choice, removed, added, extras, qty: it.qty };
    }
    if (it.type === "poke") {
      if (!hasOwn(POKE_SIZES, it.size) || !CUTLERY.includes(it.cutlery) || !it.selected || typeof it.selected !== "object") return null;
      const selected = emptySelection();
      for (const g of POKE_DATA) {
        const arr = Array.isArray(it.selected[g.key]) ? it.selected[g.key] : [];
        selected[g.key] = arr.filter((x, i) => g.items.includes(x) && arr.indexOf(x) === i);
      }
      if (selected.base.length === 0) return null;
      return { type: "poke", id: "p" + Math.random().toString(36).slice(2, 10), size: it.size, cutlery: it.cutlery, selected, qty: it.qty };
    }
    return null;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (!data || typeof data.savedAt !== "number" || Date.now() - data.savedAt > CONFIG.cartMaxAgeHours * 3600 * 1000) {
        clearSaved();
        return;
      }
      savedAt = data.savedAt;
      if (availableModes().includes(data.mode)) state.mode = data.mode;
      if (Array.isArray(data.cart)) state.cart = data.cart.map(normalizeCartItem).filter(Boolean);
    } catch (e) {
      clearSaved();
    }
  }

  // ===================================================================
  //  PREZZI (un'unica fonte per tutta la pagina)
  // ===================================================================
  function pokeBreakdown(size, selected) {
    const limits = POKE_SIZES[size];
    let total = limits.price;
    const groups = {};
    for (const g of POKE_DATA) {
      const chosen = selected[g.key] || [];
      const premium = g.premium ? chosen.filter(i => g.premium[i] != null) : [];
      const counted = CONFIG.premiumCountsInLimit ? chosen.length : chosen.length - premium.length;
      const limit = g.unlimited ? Infinity : limits[g.key];
      const extra = g.unlimited ? 0 : Math.max(0, counted - limit);
      let cost = extra * g.extraCost;
      premium.forEach(i => { cost += g.premium[i]; });
      groups[g.key] = { chosen: chosen.length, counted, limit, extra, cost };
      total += cost;
    }
    return { total: round2(total), groups };
  }

  const pokePrice = (size, selected) => pokeBreakdown(size, selected).total;

  function unitPrice(it) {
    if (it.type === "poke") return pokePrice(it.size, it.selected);
    const item = findMenuItem(it.sec, it.name);
    if (!item) return 0;
    const opt = optionOf(item, it.option);
    const base = opt ? opt.price : item.price;
    const spec = extrasSpec(item, opt);
    const extras = extrasNorm(spec, it.extras) || extrasDefault(spec);
    return round2(base + (it.added || []).reduce((s, a) => s + additionCost(a), 0) + extrasCost(spec, extras));
  }

  function cartHasAlcohol() {
    return state.cart.some(it => {
      if (it.type !== "menu") return false;
      const item = findMenuItem(it.sec, it.name);
      return !!(item && (item.alcol || optionOf(item, it.option)?.alcol));
    });
  }

  function getTotals() {
    const qty = state.cart.reduce((s, it) => s + it.qty, 0);
    const subtotal = round2(state.cart.reduce((s, it) => s + unitPrice(it) * it.qty, 0));
    const pokeQty = state.cart.reduce((s, it) => s + (it.type === "poke" ? it.qty : 0), 0);
    const eatIn = state.mode === "tavolo" ? round2(pokeQty * CONFIG.eatInFeePerPoke) : 0;
    const delivery = state.mode === "domicilio" && qty > 0 ? CONFIG.deliveryFee : 0;
    const piccinino = state.mode === "piccinino" && qty > 0 ? CONFIG.piccininoFee : 0;
    return { qty, subtotal, pokeQty, eatIn, delivery, piccinino, total: round2(subtotal + eatIn + delivery + piccinino) };
  }

  // ===================================================================
  //  ORARI
  // ===================================================================
  function parseHM(s) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(s || "");
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  }
  const minutesOf = (d) => d.getHours() * 60 + d.getMinutes();
  const slotsFor = (d) => CONFIG.hours.week[d.getDay()] || [];
  function isOpenAt(min, d) {
    return slotsFor(d).some(([a, b]) => min >= parseHM(a) && min < parseHM(b));
  }
  function todayHoursText() {
    const slots = slotsFor(new Date());
    return slots.length ? slots.map(([a, b]) => a + "–" + b).join(", ") : tr("chiuso");
  }
  function hasLaterSlotToday() {
    const now = new Date();
    return slotsFor(now).some(([, b]) => parseHM(b) > minutesOf(now) + 15);
  }

  function updateOpenStatus() {
    const banner = $("closedBanner");
    if (!CONFIG.hours.enabled) { banner.hidden = true; return; }
    const now = new Date();
    if (isOpenAt(minutesOf(now), now)) { banner.hidden = true; return; }
    banner.textContent = hasLaterSlotToday()
      ? tr("Ora siamo chiusi. Puoi ordinare scegliendo un orario di oggi: {orari}.", { orari: todayHoursText() })
      : tr("Per oggi siamo chiusi. Ti aspettiamo nei prossimi giorni!");
    banner.hidden = false;
  }

  // ===================================================================
  //  MODALITÀ (unica per pagina e carrello)
  // ===================================================================
  const piccininoOn = () => PICCININO_READY && !soldOut.has(PICCININO_ID);
  const availableModes = () => Object.keys(MODES).filter(k => k !== "piccinino" || piccininoOn());

  function modeFeeText(key) {
    if (key === "piccinino") return "+" + eur(CONFIG.piccininoFee).replace("€ ", "") + "€";
    if (key === "tavolo") return tr("+{x}€ a poké", { x: eur(CONFIG.eatInFeePerPoke).replace("€ ", "") });
    if (key === "domicilio") return "+" + eur(CONFIG.deliveryFee).replace("€ ", "") + "€";
    return "";
  }

  function modeButton(key, cls) {
    const m = MODES[key];
    const fee = modeFeeText(key);
    return h("button", {
      type: "button", class: cls, "aria-pressed": String(state.mode === key),
      dataset: { mode: key }, onclick: () => setMode(key)
    }, h("span", { class: "mode-icon", "aria-hidden": "true", text: m.icon }), m.label, fee ? h("small", { text: fee }) : null);
  }

  function renderModes() {
    const keys = availableModes();
    [["builderModes", "opt-pill"], ["cartModes", "mode-btn"]].forEach(([id, cls]) => {
      $(id).replaceChildren(...keys.map(k => modeButton(k, cls)));
      $(id).classList.toggle("four", keys.length === 4);          // quattro scelte: due per riga
    });
  }

  function setMode(key) {
    if (!availableModes().includes(key)) return;
    state.mode = key;
    document.querySelectorAll("[data-mode]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.mode === key)));

    const hint = $("builderModeHint");
    if (key === "tavolo") {
      hint.textContent = tr("Consumo al tavolo: {x} in più per ogni poké. Il numero del tavolo lo indichi nel carrello.", { x: eur(CONFIG.eatInFeePerPoke) });
      hint.hidden = false;
    } else if (key === "domicilio") {
      hint.textContent = tr("Consegna a domicilio: {x} sull'intero ordine. L'indirizzo lo indichi nel carrello.", { x: eur(CONFIG.deliveryFee) });
      hint.hidden = false;
    } else if (key === "piccinino") {
      hint.textContent = tr("Ti portiamo l'ordine al Piccinino: {x} su tutto l'ordine. Il tavolo lo indichi nel carrello e paghi al Piccinino.", { x: eur(CONFIG.piccininoFee) });
      hint.hidden = false;
    } else {
      hint.hidden = true;
    }

    const atPiccinino = key === "piccinino";
    $("tableField").hidden = key !== "tavolo" && !atPiccinino;
    $("custTableLabel").textContent = atPiccinino ? tr("N° tavolo al Piccinino") + " *" : tr("N° tavolo (facoltativo)");
    $("custTable").inputMode = atPiccinino ? "text" : "numeric";   // al Piccinino si può scrivere anche "banco"
    $("deliveryFields").hidden = key !== "domicilio";
    if ($("paymentOptions")) updatePaymentUI();
    updatePokePrice();
    renderCart();
    saveState();
  }


  // ===================================================================
  //  CIOTOLA CHE SI RIEMPIE (disegno decorativo in "Crea il tuo Blend")
  // ===================================================================
  const SVG_NS = "http://www.w3.org/2000/svg";
  function svg(tag, attrs, ...kids) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === "class") el.setAttribute("class", v);
      else if (/^[a-z-]+$/i.test(k)) el.setAttribute(k, String(v));
    }
    kids.forEach(k => k && el.append(k));
    return el;
  }
  const BOWL_COLORS = {
    "Riso sushi": "#f6f2e8", "Riso venere": "#3e2b45", "Cous cous": "#e6c98e", "Insalata": "#86b85c",
    "Proteina del giorno": "#d9895c", "Salmone crudo": "#f4896b", "Tonno crudo": "#c9414c", "Mozzarelline": "#fbfaf4",
    "Feta": "#f5f0e1", "Philadelphia": "#fffdf7", "Filetto di tonno sott'olio": "#bf9470", "Pollo": "#e3b57a",
    "Uovo": "#ffffff", "Hummus di ceci": "#d8b678",
    "Pomodorini": "#e5463a", "Ceci": "#e2c07b", "Edamame": "#78b13f", "Mais": "#f5c93f", "Germogli di soia": "#eef0c6",
    "Carote": "#f08a26", "Zucchine marinate": "#8db35a", "Cetrioli": "#a7d28a", "Melanzane": "#5b3a6b",
    "Olive nere": "#2f2a2a", "Olive verdi": "#8c9b3c", "Olive taggiasche": "#5c4b3b", "Cipolla": "#e6d3ee",
    "Cipolla caramellata": "#b8693a", "Alghe": "#2e6b3b", "Patate lesse": "#f1dcaa", "Avocado": "#9ccb62", "Mango": "#ffb42d",
    "Cipolla croccante": "#c98a48", "Noci": "#9a6a3a", "Granella di mandorle": "#ead0a6", "Granella di pistacchio": "#9cc05a",
    "Nocciole": "#b07a45", "Semi di sesamo": "#f4ecd4", "Semi di girasole": "#6d6c5f", "Semi di zucca": "#6f903a",
    "Agrodolce piccante": "#e0502f", "Maio - citronette": "#f1e3a2", "Maio - vinaigrette": "#e7d68a", "Maionese": "#f6ebc0",
    "Maionese piccante": "#f08a4b", "Maionese vegana": "#f3ebcf", "Yogurt greco": "#fbfbf6", "Teriyaki": "#6b3a1f",
    "Salsa di soia": "#4a2a14", "Soia senza glutine": "#5a3418"
  };
  // La poké è una cupola di riso vista un po' dall'alto. Un punto della cupola si indica con (u, v):
  // u da sinistra (-1) a destra (+1), v dal fondo (-1) al davanti (+1). Così ingredienti e salsa ne seguono la curva.
  const domePt = (u, v) => {
    const h = Math.sqrt(Math.max(0, 1 - u * u - v * v));
    return [60 + 49 * u, 45 + 11.5 * v - 23.3 * h];
  };
  const bowlState = { pieces: new Map(), sauces: new Map(), tops: new Map(), bases: new Map(), leaving: new Map(), baseOrder: [] };

  // Forma dei pezzi per ingrediente (le proteine sono cubetti, salvo eccezioni)
  const BOWL_SHAPE = {
    "Mango": "cubes", "Patate lesse": "cubes", "Feta": "cubes",
    "Philadelphia": "blob", "Hummus di ceci": "blob",
    "Mozzarelline": "balls", "Pomodorini": "halves", "Uovo": "egg",
    "Avocado": "slices", "Zucchine marinate": "slices", "Cetrioli": "slices", "Melanzane": "slices",
    "Carote": "sticks", "Germogli di soia": "sticks", "Alghe": "sticks", "Cipolla": "sticks", "Cipolla caramellata": "sticks"
  };
  function tintOf(hex, k) {
    const n = parseInt(String(hex).slice(1), 16);
    if (Number.isNaN(n)) return hex;
    const mix = (c) => Math.round(c + (255 - c) * k);
    return "#" + [n >> 16, (n >> 8) & 255, n & 255].map(c => mix(c).toString(16).padStart(2, "0")).join("");
  }

  // Un gruppetto di pezzi disegnato attorno a (0,0), largo circa 10
  function bowlPiece(group, item) {
    const c = BOWL_COLORS[item] || "#c9c2b3";
    const kind = BOWL_SHAPE[item] || (group === "protein" ? "protein" : "dots");
    const g = svg("g", { class: "bowl-item drop" });
    const E = (tag, a) => g.append(svg(tag, Object.assign({ class: "edge" }, a)));
    const cube = (x, y, w, hgt, col) => {
      E("rect", { x: x - w / 2, y: y - hgt / 2, width: w, height: hgt, rx: w * 0.17, fill: col });
      g.append(svg("rect", { x: x - w / 2, y: y - hgt / 2, width: w, height: hgt * 0.3, rx: w * 0.1, fill: tintOf(col, 0.38) }));
    };
    if (kind === "protein") { cube(-3.3, 0.5, 6, 4.5, c); cube(3.3, -0.5, 6, 4.5, c); }
    else if (kind === "cubes") { cube(-2.3, -1.1, 3.8, 3.8, c); cube(2.3, -1.1, 3.8, 3.8, c); cube(0, 3.1, 3.8, 3.8, c); }
    else if (kind === "blob") { E("ellipse", { cx: -2, cy: 0.4, rx: 3.4, ry: 2.4, fill: c }); E("ellipse", { cx: 2.3, cy: -0.5, rx: 3.1, ry: 2.2, fill: c }); }
    else if (kind === "balls") { for (const [x, y] of [[-3, -1], [1, -1.6], [-1, 1.8], [3.2, 1.4]]) E("circle", { cx: x, cy: y, r: 1.9, fill: c }); }
    else if (kind === "halves") {
      for (const [x, y] of [[-5, 0], [0, 0.8], [5, 0]]) { E("circle", { cx: x, cy: y, r: 2.2, fill: c }); g.append(svg("circle", { cx: x, cy: y, r: 1, fill: "#f7b2a6" })); }
    } else if (kind === "slices") { for (const x of [-3.6, 0, 3.6]) E("ellipse", { cx: x, cy: 0, rx: 1.5, ry: 3.8, fill: c, transform: `rotate(18 ${x} 0)` }); }
    else if (kind === "sticks") { for (const [x, y] of [[0, -2.6], [0.5, 0], [0, 2.6]]) E("rect", { x: x - 4.5, y: y - 0.7, width: 9, height: 1.4, rx: 0.7, fill: c }); }
    else if (kind === "egg") { for (const x of [-2.7, 2.7]) { E("ellipse", { cx: x, cy: 0, rx: 2.5, ry: 3.1, fill: "#fff" }); g.append(svg("circle", { cx: x, cy: 0.3, r: 1.3, fill: "#f6b428" })); } }
    else { for (const [x, y] of [[-3.2, 1], [0, 1], [3.2, 1], [-1.6, -1.6], [1.6, -1.6]]) E("circle", { cx: x, cy: y, r: 1.6, fill: c }); }
    return svg("g", { class: "bowl-slot" }, g);
  }

  // Dove va ogni ingrediente: proteine raccolte al centro, veggy in anello attorno (due anelli se sono tanti)
  function bowlLayout(proteins, veggies) {
    const out = new Map();
    const place = (key, u, v, scale) => {
      const [x, y] = domePt(u, v);
      const depth = 0.86 + 0.16 * ((v + 0.7) / 1.55);          // davanti un filo più grandi, dietro più piccoli
      out.set(key, { x, y, s: scale * depth });
    };
    const P = proteins.length;
    const PROT = {
      1: [[0, 0.22]], 2: [[-0.15, 0.22], [0.15, 0.22]], 3: [[-0.16, 0.3], [0.16, 0.3], [0, 0.08]],
      4: [[-0.16, 0.32], [0.16, 0.32], [-0.16, 0.08], [0.16, 0.08]]
    };
    const pPos = PROT[P] || proteins.map((_, i) => {
      const a = Math.PI / 2 + i * 2 * Math.PI / P;
      return [0.22 * Math.cos(a), 0.18 + 0.2 * Math.sin(a)];
    });
    const pScale = P <= 3 ? 1.3 : P === 4 ? 1.15 : 1;
    proteins.forEach((k, i) => place(k, pPos[i][0], pPos[i][1], pScale));

    const N = veggies.length;
    if (!N) return out;
    // Arco che passa davanti alle proteine, da un fianco all'altro: la cima della cupola resta libera
    const arc = (list, ru, rv, scale) => {
      const n = list.length, spread = n === 1 ? 0 : Math.min(Math.PI + 0.7, 0.75 * (n - 1));
      list.forEach((k, i) => {
        const a = Math.PI / 2 + (n === 1 ? 0 : spread / 2 - i * spread / (n - 1));
        place(k, ru * Math.cos(a), 0.14 + rv * Math.sin(a), scale);
      });
    };
    if (N <= 7) arc(veggies, 0.72, 0.7, [1.35, 1.35, 1.35, 1.3, 1.25, 1.18, 1.1][N - 1]);
    else {
      const outer = Math.ceil(N * 0.55), sc = N <= 10 ? 1 : 0.9;
      arc(veggies.slice(0, outer), 0.75, 0.72, sc);
      arc(veggies.slice(outer), 0.45, 0.4, sc * 0.92);
    }
    return out;
  }

  // Filo di salsa appoggiato sulla cupola: un'onda vista dall'alto che, sulla cupola, si curva da sola
  function saucePath(phase) {
    const u0 = -0.84, u1 = 0.84, n = 48, pts = [];
    for (let i = 0; i <= n; i++) {
      const u = u0 + (u1 - u0) * i / n;
      const v = 0.14 + Math.sqrt(Math.max(0, 1 - u * u)) * 0.66 * Math.sin(Math.PI * 3.5 * (u - u0) / (u1 - u0) + phase);
      const [x, y] = domePt(u, v);
      pts.push(x.toFixed(1) + " " + y.toFixed(1));
    }
    return "M" + pts.join(" ");
  }

  function bowlLeave(el) {
    if (reduceMotion || !el.firstChild) { el.remove(); return; }
    el.firstChild.classList.remove("drop");
    el.firstChild.classList.add("leave");
    setTimeout(() => el.remove(), 260);
  }

  function syncBowlGroup(map, wanted, parent, make) {
    for (const [key, el] of map) if (!wanted.includes(key)) { bowlLeave(el); map.delete(key); }
    wanted.forEach((key, i) => {
      if (map.has(key)) return;
      const el = make(key, i);
      map.set(key, el);
      parent.append(el);
    });
  }

  // Ciotola agganciata in alto: è il browser ad avvisare quando cambia l'altezza dell'intestazione e quando la ciotola si
  // aggancia (serve per l'ombra). Niente misure a ogni tocco: costringerebbero il telefono a ricalcolare tutta la pagina.
  let bowlStuck = false;
  function paintSticky() {
    const canStick = state.poke.selected.base.length > 0;       // segue lo scorrimento solo dopo aver scelto la base
    $("bowlRow").classList.toggle("can-stick", canStick);
    $("bowlRow").classList.toggle("is-stuck", canStick && bowlStuck);
  }
  function setupStickyBowl() {
    if (!("IntersectionObserver" in window && "ResizeObserver" in window)) return;
    const top = $("stickyTop");
    let io = null, last = -1;
    new ResizeObserver(() => {
      const height = top.offsetHeight;
      if (height === last) return;
      last = height;
      $("bowlRow").style.setProperty("--sticky-h", height + "px");      // solo qui: su tutta la pagina ricalcolerebbe ogni stile
      if (io) io.disconnect();
      // Lo "schermo" osservato va dal bordo dell'intestazione in giù, senza fine: così l'avviso arriva anche con un salto
      // dalla fine della pagina all'inizio
      io = new IntersectionObserver(entries => {
        bowlStuck = !entries[entries.length - 1].isIntersecting;
        paintSticky();
      }, { rootMargin: `-${height + 7}px 0px 100000px 0px` });
      io.observe($("bowlSentinel"));
    }).observe(top);
  }

  // Basi: ognuna è una collinetta con la sua parte di ciotola (metà, un terzo...).
  // Tutte compaiono con la stessa animazione; quando si toglie, la base scende piano e poi le altre si allargano.
  const BASE_FALL_MS = 750;
  const MOUND = "M11 45 C17 28 40 19 60 19 C80 19 103 28 109 45 A49 11.5 0 0 1 11 45 Z";
  function layoutBases() {
    const order = bowlState.baseOrder, n = order.length, w = 100 / Math.max(1, n);
    order.forEach((k, i) => {
      const p = bowlState.bases.get(k) || bowlState.leaving.get(k);
      if (!p) return;
      p.rect.setAttribute("x", (10 + i * w).toFixed(2));
      p.rect.setAttribute("width", (w + (i < n - 1 ? 0.3 : 0)).toFixed(2));
    });
  }
  function syncBases(wanted) {
    const host = $("bowlBase");
    for (const [k, p] of bowlState.bases) {
      if (wanted.includes(k)) continue;
      bowlState.bases.delete(k);
      bowlState.leaving.set(k, p);
      p.el.classList.remove("rise");
      p.el.classList.add("fall");
      p.timer = setTimeout(() => {
        p.el.remove();
        bowlState.leaving.delete(k);
        bowlState.baseOrder = bowlState.baseOrder.filter(x => x !== k);
        host.classList.add("widen");                 // chi resta si allarga dolcemente
        layoutBases();
        setTimeout(() => host.classList.remove("widen"), 500);
      }, BASE_FALL_MS);
    }
    wanted.forEach(k => {
      if (bowlState.bases.has(k)) return;
      const old = bowlState.leaving.get(k);           // riselezionata mentre scendeva: si riparte da capo
      if (old) { clearTimeout(old.timer); old.el.remove(); bowlState.leaving.delete(k); bowlState.baseOrder = bowlState.baseOrder.filter(x => x !== k); }
      const rect = svg("rect", { y: 17, height: 41, fill: BOWL_COLORS[k] || "#f6f2e8" });
      const edge = svg("path", { class: "bowl-base-edge", d: MOUND });
      const el = svg("g", { class: "bowl-part rise" }, svg("g", { "clip-path": "url(#bowlBaseClip)" }, rect, edge));
      bowlState.bases.set(k, { el, rect });
      bowlState.baseOrder.push(k);
      host.append(el);
    });
    host.classList.remove("widen");                   // all'aggiunta le altre basi si stringono subito, senza scivolare
    layoutBases();
  }

  function renderBowl() {
    const sel = state.poke.selected;
    if (state.poke.size) $("pokeBowl").dataset.size = state.poke.size; else delete $("pokeBowl").dataset.size;
    paintSticky();
    syncBases(sel.base);

    // Ombra e riflesso del riso, solo quando c'è almeno una base
    $("bowlGloss").classList.toggle("on", sel.base.length > 0);

    // Proteine al centro e veggy ad anello: le posizioni si ricalcolano quando cambia il numero e i pezzi scivolano
    const prots = sel.protein.map(i => "protein|" + i), vegs = sel.veggy.map(i => "veggy|" + i);
    const wanted = [...prots, ...vegs];
    for (const [key, el] of bowlState.pieces) if (!wanted.includes(key)) { bowlLeave(el); bowlState.pieces.delete(key); }
    const layout = bowlLayout(prots, vegs);
    wanted.forEach(key => {
      const [group, item] = key.split("|");
      let el = bowlState.pieces.get(key);
      const pos = layout.get(key);
      const tf = `translate(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px) scale(${pos.s.toFixed(3)})`;
      if (!el) {
        el = bowlPiece(group, item);
        el.style.transition = "none";                       // il pezzo nuovo nasce già al suo posto e "cade"
        el.style.transform = tf;
        bowlState.pieces.set(key, el);
        $(group === "protein" ? "bowlProt" : "bowlVeg").append(el);
        requestAnimationFrame(() => { el.style.transition = ""; });
      } else el.style.transform = tf;
    });

    // Salse: sempre almeno due fili incrociati (una salsa sola fa due passaggi), uno per salsa se sono di più
    const S = sel.salsa.length, L = S === 1 ? 2 : S;
    const lines = [];
    for (let k = 0; k < L; k++) {
      const item = S === 1 ? sel.salsa[0] : sel.salsa[k];
      lines.push({ key: item + "#" + (S === 1 ? k : 0), item, phase: k * 2 * Math.PI / L });
    }
    const keys = lines.map(l => l.key);
    for (const [key, el] of bowlState.sauces) if (!keys.includes(key)) {
      el.style.opacity = "0"; setTimeout(() => el.remove(), 260); bowlState.sauces.delete(key);
    }
    lines.forEach(l => {
      let el = bowlState.sauces.get(l.key);
      if (!el) {
        el = svg("path", { class: "bowl-sauce", pathLength: 100 });
        bowlState.sauces.set(l.key, el);
        $("bowlSauce").append(el);
      }
      el.setAttribute("d", saucePath(l.phase));
      el.setAttribute("stroke", BOWL_COLORS[l.item] || "#e7d68a");
    });

    // Topping: puntini sparsi in modo regolare sopra il centro della cupola
    syncBowlGroup(bowlState.tops, sel.topping.slice(), $("bowlTopping"), (item, i) => {
      const g = svg("g", { class: "bowl-item drop" });
      for (let k = 0; k < 9; k++) {
        const a = k * 2.39996 + i * 1.1, r = 0.16 + ((k * 7 + i * 3) % 10) / 10 * 0.36;
        const [x, y] = domePt(r * Math.cos(a), 0.16 + r * Math.sin(a) * 0.9);
        g.append(svg("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: 0.95, fill: BOWL_COLORS[item] || "#f4ecd4", class: "edge" }));
      }
      return svg("g", null, g);
    });
  }

  // ===================================================================
  //  IL PRODOTTO VOLA NEL CARRELLO
  // ===================================================================
  function flyToCart(from, emoji) {
    const bar = $("cartBar");
    const bump = () => replayAnimation(bar, "bump");
    const target = bar && !bar.hidden ? bar.querySelector(".cart-bag") : null;
    if (reduceMotion || !from || !target || !from.isConnected) { bump(); return; }
    const a = from.getBoundingClientRect();
    // Posizione finale del carrello senza contare la sua animazione d'entrata (al primo prodotto sta ancora salendo)
    const bx = bar.offsetLeft + target.offsetLeft, by = bar.offsetTop + target.offsetTop;
    const b = { left: bx, top: by, width: target.offsetWidth, height: target.offsetHeight };
    if (!a.width || !b.width) { bump(); return; }
    const fly = h("span", { class: "fly-item", "aria-hidden": "true", text: emoji });
    document.body.append(fly);
    // In primo piano anche sopra una finestra aperta, dove il browser lo permette
    if (typeof fly.showPopover === "function") { try { fly.popover = "manual"; fly.showPopover(); } catch (e) { /* va bene lo stesso */ } }
    const sx = a.left + a.width / 2, sy = a.top + a.height / 2;
    const tx = b.left + b.width / 2, ty = b.top + b.height / 2;
    const mx = (sx + tx) / 2, my = Math.min(sy, ty) - Math.min(140, Math.abs(ty - sy) * 0.45 + 50);
    const at = (x, y, s, o) => ({ transform: `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${s})`, opacity: o });
    const anim = fly.animate([
      at(sx, sy, 0.6, 0),
      { ...at(sx, sy - 10, 1.15, 1), offset: 0.12 },
      { ...at(mx, my, 1, 1), offset: 0.5 },
      { ...at(tx, ty, 0.45, 0.9), offset: 1 }
    ], { duration: 720, easing: "cubic-bezier(0.45, 0, 0.25, 1)", fill: "forwards" });
    anim.onfinish = () => { fly.remove(); bump(); };
    anim.oncancel = () => fly.remove();
  }

  // ===================================================================
  //  CREA LA TUA POKÉ
  // ===================================================================
  // Cosa include ogni misura, una riga per gruppo: numero allineato a sinistra, nome accanto
  const SIZE_ROWS = [
    ["base", "base", "basi"],
    ["protein", "proteina", "proteine"],
    ["veggy", "veggy", "veggy"],
    ["salsa", "salsa", "salse"],
    ["topping", "topping", "topping"]
  ];

  // Ciotolina disegnata per ogni misura: stessa forma, grandezza diversa, appoggiata sulla stessa linea
  const SIZE_SCALE = { Piccolo: 0.68, Medio: 0.84, Grande: 1 };
  function sizeBowl(name) {
    const k = SIZE_SCALE[name] || 1, t = `translate(${(60 - 60 * k).toFixed(1)} ${(46 - 46 * k).toFixed(1)}) scale(${k})`;
    return svg("svg", { class: "size-bowl", viewBox: "0 0 120 46", "aria-hidden": "true", focusable: "false" },
      svg("g", { transform: t },
        svg("path", { class: "sb-rice", d: "M16 22 C24 9 42 4 60 4 C78 4 96 9 104 22 Z" }),
        svg("path", { class: "sb-body", d: "M10 20 C12 36 32 46 60 46 C88 46 108 36 110 20 Z" })));
  }

  function renderSizes() {
    $("sizeGrid").replaceChildren(...Object.entries(POKE_SIZES).map(([name, cfg]) =>
      h("button", {
        type: "button", class: "size-card", "aria-pressed": String(state.poke.size === name),
        dataset: { size: name }, onclick: () => setPokeSize(name)
      },
        sizeBowl(name),
        h("strong", { text: name }),
        h("span", { class: "price", text: eur(cfg.price) }),
        h("ul", { class: "size-incl", "aria-label": "Incluso" },
          SIZE_ROWS.map(([key, one, many]) => h("li", null,
            h("b", { text: String(cfg[key]) }),
            h("span", { text: cfg[key] === 1 ? tr(one) : trLabel(many) })
          )))
      )
    ));
  }

  function setPokeSize(name) {
    state.poke.size = name;
    $("pokeBowl").dataset.size = name;
    document.querySelectorAll("#sizeGrid [data-size]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.size === name)));
    updateIngredientsUI();
    updatePokePrice();
  }

  function setCutlery(val) {
    if (!CUTLERY.includes(val)) return;
    state.poke.cutlery = val;
    document.querySelectorAll("[data-cutlery]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.cutlery === val)));
  }

  function renderIngredients() {
    const extraOf = (key) => eur(POKE_DATA.find(g => g.key === key).extraCost).slice(2);
    $("builderIntro").textContent =
      tr("Ogni misura include un certo numero di ingredienti. Oltre il limite: +{a}€ per aggiunta, +{b}€ per proteina. Avocado e mango +{a}€.",
        { a: extraOf("veggy"), b: extraOf("protein") });

    $("ingredientsContainer").replaceChildren(...POKE_DATA.map((g, idx) =>
      h("details", { class: "ing-group", open: idx < 2, dataset: { group: g.key } },
        h("summary", null,
          h("h4", { text: g.label }),
          h("span", { class: "counter-badge", dataset: { badge: g.key } })
        ),
        h("div", { class: "ing-grid" }, g.items.map(item =>
          h("button", {
            type: "button", class: "ing-chip", "aria-pressed": "false",
            dataset: { group: g.key, item }, onclick: () => toggleIngredient(g.key, item)
          }, item, g.premium && g.premium[item] ? h("span", { class: "sup", text: "(+" + eur(g.premium[item]).slice(2) + "€)" }) : null)
        ))
      )
    ));
    updateIngredientsUI();
  }

  function updateIngredientsUI(changedGroup) {
    const { groups } = pokeBreakdown(state.poke.size, state.poke.selected);
    document.querySelectorAll("#ingredientsContainer .ing-chip[data-group]").forEach(chip => {
      const sel = state.poke.selected[chip.dataset.group].includes(chip.dataset.item);
      chip.setAttribute("aria-pressed", String(sel));
    });
    POKE_DATA.forEach(g => {
      const badge = document.querySelector(`[data-badge="${g.key}"]`);
      const info = groups[g.key];
      if (g.unlimited) {
        badge.textContent = tr("{n} selezionati", { n: info.chosen });
        badge.classList.remove("extra");
      } else if (info.extra > 0) {
        badge.textContent = `${info.counted}/${info.limit} ${tr("incl.")} · +${eur(info.extra * g.extraCost).slice(2)}€`;
        badge.classList.add("extra");
      } else {
        badge.textContent = `${info.counted}/${info.limit} ${tr("incl.")}`;
        badge.classList.remove("extra");
      }
      if (g.key === changedGroup) replayAnimation(badge, "bump");
    });
    renderBowl();
  }

  function updateSteps() {
    const done = state.poke.selected.base.length > 0;
    const n = $("step3Num");
    n.classList.toggle("done", done);
    n.textContent = done ? "✓" : "3";
  }

  function toggleIngredient(groupKey, item) {
    if (ingSoldOut(groupKey, item)) { showToast(tr("{x} oggi è finito", { x: tr(item) })); return; }
    const arr = state.poke.selected[groupKey];
    const i = arr.indexOf(item);
    if (i > -1) arr.splice(i, 1); else arr.push(item);
    if (groupKey === "base" && arr.length) $("pokeError").hidden = true;
    updateSteps();
    updateIngredientsUI(groupKey);
    updatePokePrice();
  }

  function updatePokePrice() {
    const base = pokePrice(state.poke.size, state.poke.selected);
    const eatIn = state.mode === "tavolo" ? CONFIG.eatInFeePerPoke : 0;
    const el = $("pokeLivePrice");
    const text = eur(base + eatIn);
    if (el.textContent !== text) {
      el.textContent = text;
      replayAnimation(el, "pulse");
    }
    // Prezzo e riepilogo anche accanto alla ciotola, che resta visibile mentre si scorre
    const live = $("bowlLivePrice");
    if (live && live.textContent !== text) { live.textContent = text; replayAnimation(live, "pulse"); }
    const sub = $("bowlLiveSub");
    if (sub) {
      const n = Object.values(state.poke.selected).reduce((a, l) => a + l.length, 0);
      sub.textContent = state.poke.size ? `${tr(state.poke.size)}\u00a0· ${n}\u00a0${tr(n === 1 ? "ingrediente" : "ingredienti")}` : "";   // va a capo solo dopo "·" sugli schermi stretti
    }
    const note = $("pokePriceNote");
    if (state.mode === "tavolo") {
      note.textContent = tr("Include {x} di consumo al tavolo", { x: eur(eatIn) });
      note.hidden = false;
    } else if (state.mode === "domicilio") {
      note.textContent = "+ " + tr("{x} di consegna sull'ordine", { x: eur(CONFIG.deliveryFee) });
      note.hidden = false;
    } else if (state.mode === "piccinino") {
      note.textContent = "+ " + tr("{x} di servizio al Piccinino sull'ordine", { x: eur(CONFIG.piccininoFee) });
      note.hidden = false;
    } else {
      note.hidden = true;
    }
  }

  function addCustomPoke() {
    const err = $("pokeError");
    if (state.poke.selected.base.length === 0) {
      err.textContent = tr("Scegli almeno una base per la tua poké.");
      err.hidden = false;
      replayAnimation(err, "form-error");
      const baseGroup = document.querySelector('details[data-group="base"]');
      baseGroup.open = true;
      baseGroup.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
      return;
    }
    err.hidden = true;

    if (!roomFor(1)) return;
    const selected = {};
    for (const k of Object.keys(state.poke.selected)) selected[k] = state.poke.selected[k].slice();
    state.cart.push({
      type: "poke", id: "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      size: state.poke.size, cutlery: state.poke.cutlery, selected, qty: 1
    });

    state.poke.selected = emptySelection();
    renderCart();
    saveState();
    replayAnimation($("addPokeBtn"), "added");
    flyToCart($("addPokeBtn"), "🥗");
    showToast("Poké aggiunta al carrello 🥗");
    // La ciotola si svuota e il prezzo si azzera al frame dopo, quando il volo è già partito
    requestAnimationFrame(() => { updateSteps(); updateIngredientsUI(); updatePokePrice(); });
  }

  // ===================================================================
  //  MENU
  // ===================================================================
  // "☕ Caffetteria" -> bollino con l'icona + testo
  function splitIcon(title) {
    const i = title.indexOf(" ");
    if (i < 1) return [title];
    return [h("span", { class: "sec-icon", "aria-hidden": "true", text: title.slice(0, i) }), title.slice(i + 1)];
  }

  // ----- Filtri del menu -----
  const FILTERS = [
    { id: "vegetariano", label: "🥕 Vegetariano", ok: v => v.dieta === "vegano" || v.dieta === "vegetariano" },
    { id: "vegano", label: "🌱 Vegano", ok: v => v.dieta === "vegano" },
    { id: "glutine", label: "🌾 Senza glutine", ok: v => !v.partial && !v.allergens.includes(AL.G) },
    { id: "latte", label: "🥛 Senza latte", ok: v => !v.partial && !v.allergens.includes(AL.L) }
  ];
  const activeFilters = new Set();
  const itemPasses = (item) => !activeFilters.size ||
    variantsOf(item).some(v => FILTERS.every(f => !activeFilters.has(f.id) || f.ok(v)));

  function renderFilterBar() {
    return h("div", { class: "filter-bar reveal", id: "filterBar" },
      h("p", { class: "filter-title", id: "lbl-filtri", text: "Filtra il menu" }),
      h("div", { class: "filter-row", role: "group", "aria-labelledby": "lbl-filtri" }, FILTERS.map(f =>
        h("button", { type: "button", class: "filter-pill", "aria-pressed": "false", dataset: { filter: f.id },
          onclick: (e) => {
            if (activeFilters.has(f.id)) activeFilters.delete(f.id); else activeFilters.add(f.id);
            e.currentTarget.setAttribute("aria-pressed", String(activeFilters.has(f.id)));
            applyFilters();
          } }, f.label)
      )),
      h("p", { class: "filter-note", id: "filterNote", hidden: true,
        text: "Vedi solo i prodotti con le indicazioni del locale. Con un'allergia grave chiedi sempre al personale." })
    );
  }

  const cards = new Map();                                   // "sezione|piatto" → la sua scheda nella pagina

  function applyFilters() {
    MENU_SECTIONS.forEach(sec => {
      let shown = 0;
      sec.items.forEach(item => {
        const ok = itemPasses(item);
        cards.get(sec.id + "|" + item.name).hidden = !ok;
        if (ok) shown++;
      });
      const sub = $("sub-" + sec.id);
      if (sub) sub.textContent = activeFilters.size ? tr("{a} di {b} proposte", { a: shown, b: sec.items.length }) : tr("{n} proposte", { n: sec.items.length });
      const empty = $("empty-" + sec.id);
      if (empty) empty.hidden = shown > 0;
    });
    $("filterNote").hidden = activeFilters.size === 0;
  }

  function renderMenu() {
    $("menuContainer").replaceChildren(renderFilterBar(), ...MENU_SECTIONS.map(sec =>
      h("section", { id: "sec-" + sec.id, class: "menu-section", "aria-labelledby": "t-" + sec.id },
        h("div", { class: "sec-head reveal" },
          h("h2", { class: "sec-title", id: "t-" + sec.id }, ...splitIcon(sec.title)),
          h("p", { class: "sec-sub", id: "sub-" + sec.id, text: tr("{n} proposte", { n: sec.items.length }) })
        ),
        h("div", { class: "menu-grid" }, sec.items.map(item => dishCard(sec, item))),
        h("p", { class: "filter-empty", id: "empty-" + sec.id, hidden: true, text: "Nessun prodotto di questa sezione con i filtri scelti." })
      )
    ));
  }

  // ----- Helper per prodotti con varianti -----
  const optionOf = (item, name) => (item.options || []).find(o => o.name === name) || null;
  const choiceSpec = (item, opt) => (opt && opt.choose) || item.choose || null;
  // Scelte combinabili (es. latte, formato, sciroppo): una per gruppo, ognuna col suo supplemento
  const extrasSpec = (item, opt) => (opt && opt.extras) || item.extras || null;
  const extrasDefault = (spec) => spec ? spec.map(g => g.values[0].name) : [];
  function extrasNorm(spec, arr) {
    if (!spec) return (arr === undefined || (Array.isArray(arr) && arr.length === 0)) ? [] : null;
    if (arr === undefined) return extrasDefault(spec);
    if (!Array.isArray(arr) || arr.length !== spec.length) return null;
    return spec.every((g, i) => typeof arr[i] === "string" && g.values.some(v => v.name === arr[i])) ? arr.slice() : null;
  }
  const extraValue = (spec, i, name) => spec[i].values.find(v => v.name === name);
  const extrasCost = (spec, arr) => spec ? round2(arr.reduce((s, n, i) => s + extraValue(spec, i, n).add, 0)) : 0;
  // Solo le scelte diverse da quella di base, per carrello e WhatsApp
  // "shown": testi per lo schermo, nella lingua del cliente; altrimenti in italiano, per il locale
  const extrasRows = (spec, arr, shown) => spec ? arr.map((n, i) => i < spec.length && n !== spec[i].values[0].name
    ? { label: shown ? trLabel(spec[i].label) : spec[i].label, value: (shown ? tr(n) : n) + (extraValue(spec, i, n).add ? ` (+${eur(extraValue(spec, i, n).add).slice(2)}€)` : "") } : null).filter(Boolean) : [];
  function ingredientsOf(sec, item, opt) {
    if (!sec || !sec.removable) return null;
    if (opt) return dishIngredients(opt);
    return item.options ? null : dishIngredients(item);
  }
  const needsChooser = (item) => !!(item.options || item.choose || item.extras);
  // La variante base è la più economica (a parità di prezzo, la prima)
  const baseOption = (item) => item.options ? item.options.reduce((a, o) => o.price < a.price ? o : a, item.options[0]) : null;
  function priceLabel(item) {
    if (!item.options) return eur(item.price);
    const prices = item.options.map(o => o.price);
    const min = Math.min(...prices), max = Math.max(...prices);
    return min === max ? eur(min) : tr("da {x}", { x: eur(min) });
  }

  function dishCard(sec, item) {
    let img = null;
    if (item.img) {
      img = h("img", { class: "dish-img", src: item.img, alt: item.name, loading: "lazy", decoding: "async", width: 400, height: 160 });
      img.addEventListener("error", () => img.remove(), { once: true });
    }
    const sm = summaryOf(variantsOf(item));
    let optionNames = null;
    if (item.options) {
      const shown = item.options.slice(0, 4).map(o => h("span", { class: "mini-chip", dataset: { opt: o.name }, text: o.name }));
      const more = item.options.length - 4;
      optionNames = h("div", { class: "mini-chips", "aria-label": tr("Varianti") + ": " + item.options.map(o => tr(o.name)).join(", ") },
        shown, more > 0 ? h("span", { class: "mini-chip more", text: "+" + more }) : null);
    }

    let actions;
    if (needsChooser(item)) {
      actions = h("button", { type: "button", class: "add-btn", "aria-label": tr("Scegli {x}", { x: tr(item.name) }),
        onclick: () => openProduct(sec, item) }, (item.options ? tr("Scegli la variante") : tr("Scegli {x}", { x: low(trLabel(item.choose.label)) })) + " ›");
    } else {
      const btn = h("button", { type: "button", class: "add-btn", "aria-label": tr("Aggiungi {x} al carrello", { x: tr(item.name) }) }, "+ Aggiungi");
      btn.addEventListener("click", () => { addMenuItem(sec.id, item, {}, 1); replayAnimation(btn, "added"); });
      actions = ingredientsOf(sec, item, null)
        ? h("div", { class: "dish-actions" },
            h("button", { type: "button", class: "edit-btn", "aria-label": tr("Modifica {x}", { x: tr(item.name) }), onclick: () => openProduct(sec, item) }, "✏️ Modifica"),
            btn)
        : btn;
    }

    const key = sec.id + "|" + item.name;
    const card = h("article", { class: "dish-card reveal", dataset: { key } },
      img,
      h("div", { class: "dish-body" },
        h("div", { class: "dish-top" },
          h("h3", { class: "dish-name", text: item.name }),
          h("span", { class: "dish-price", text: priceLabel(item) })
        ),
        item.desc ? h("p", { class: "dish-desc", text: item.desc }) : null,
        optionNames,
        h("div", { class: "dish-meta" },
          item.options ? h("span", { class: "tag", text: tr("{n} varianti", { n: item.options.length }) }) : null,
          item.alcol ? h("span", { class: "tag tag-18", text: "18+ alcolico" }) : null,
          infoTags(sm)
        ),
        allergenLine(sm, "dish-allergens", item.name),
        actions
      )
    );
    cards.set(key, card);
    return card;
  }

  const menuItemId = (secId, name, option = "", choice = "", removed = [], added = [], extras = []) =>
    ["m", secId, name, option, choice, removed.slice().sort().join("+"), added.slice().sort().join("+"), extras.join("+")].join("|");

  function roomFor(n) {
    if (getTotals().qty + n <= MAX_TOTAL_QTY) return true;
    showToast(tr("Massimo {n} pezzi per ordine: per ordini più grandi chiama il locale", { n: MAX_TOTAL_QTY }));
    return false;
  }

  function addMenuItem(secId, item, mods, qty) {
    if (soldOut.has(menuKey(secId, item.name, mods.option || ""))) { showToast("Questo prodotto oggi è esaurito"); return; }
    if (!roomFor(qty)) return;
    const origin = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
    const option = mods.option || "";
    const choice = mods.choice || "";
    const removed = mods.removed || [];
    const added = mods.added || [];
    const extras = mods.extras || [];
    const id = menuItemId(secId, item.name, option, choice, removed, added, extras);
    const existing = state.cart.find(c => c.id === id);
    if (existing) {
      existing.qty = Math.min(MAX_QTY, existing.qty + qty);
    } else {
      state.cart.push({ type: "menu", id, sec: secId, name: item.name, option, choice, removed: removed.slice(), added: added.slice(), extras: extras.slice(), qty: Math.min(MAX_QTY, qty) });
    }
    renderCart();
    saveState();
    const sec = findSection(secId);
    const icon = sec ? (sec.title.match(/^\p{Extended_Pictographic}\uFE0F?/u) || ["🛍️"])[0] : "🛍️";
    flyToCart(origin, icon);
    const label = tr(item.name) + (option ? " " + low(tr(option)) : "");
    showToast(tr("{x} nel carrello ✓", { x: (qty > 1 ? qty + "× " : "") + label }));
  }


  // ----- Allergeni e indicazioni di un prodotto -----
  const alShort = (a) => AL_SHORT[a] || a;                     // nome breve in italiano
  const alName = (a) => tr(alShort(a));
  // "G L ?" → i due allergeni, e l'elenco non è completo; senza riga non si sa niente
  function alRead(line) {
    if (line === undefined) return { allergens: null, partial: true };
    const codes = line.split(/\s+/).filter(Boolean);
    return { allergens: codes.filter(c => c !== "?").map(c => AL[c]), partial: codes.includes("?") };
  }
  // Scelte combinabili: il latte di soia al posto del latte cambia gli allergeni, di uno sciroppo non si conoscono
  function withSwaps(info, spec, extras) {
    if (!spec || !info.allergens) return info;
    let al = info.allergens.slice(), partial = info.partial;
    spec.forEach((g, i) => {
      const v = g.values.find(x => x.name === extras[i]);
      if (v && v.swap) { al = al.filter(a => a !== AL[v.swap[0]]); if (!al.includes(AL[v.swap[1]])) al.push(AL[v.swap[1]]); }
      if (v && g.ask && v !== g.values[0]) partial = true;
    });
    return Object.assign({}, info, { allergens: al, partial });
  }
  // Ingredienti aggiunti: gli allergeni si sommano. Togliere un ingrediente invece non ne toglie mai: in cucina restano le tracce
  function withAdded(info, added) {
    if (!added.size) return info;
    const al = (info.allergens || []).slice();
    let partial = info.partial;
    added.forEach(i => {
      const x = alRead(ADD_INFO[i]);
      (x.allergens || []).forEach(a => { if (!al.includes(a)) al.push(a); });
      partial = partial || x.partial;
    });
    return Object.assign({}, info, { allergens: al, partial });
  }

  function infoFor(item, opt, choice) {
    const keys = [];
    if (opt && choice) keys.push(item.name + "|" + opt.name + "::" + choice);
    if (choice) keys.push(item.name + "::" + choice);
    if (opt) keys.push(item.name + "|" + opt.name);
    keys.push(item.name);
    const k = keys.find(x => hasOwn(MENU_INFO, x));
    const dk = keys.find(x => hasOwn(DIETA, x));
    return Object.assign(alRead(MENU_INFO[k]), {
      surgelato: keys.some(x => SURGELATI.has(x)),
      piccante: keys.some(x => PICCANTI.has(x)),
      dieta: dk === undefined ? null : DIETA[dk]
    });
  }
  // Tutte le combinazioni ordinabili di un prodotto (varianti × scelte)
  function variantsOf(item) {
    const out = [];
    (item.options || [null]).forEach(o => {
      const spec = choiceSpec(item, o);
      (spec ? spec.values : [""]).forEach(c => out.push(Object.assign({ opt: o, choice: c }, infoFor(item, o, c))));
    });
    return out;
  }
  function summaryOf(list) {
    const known = list.filter(v => v.allergens);
    const union = EU_ALLERGENS.filter(a => known.some(v => v.allergens.includes(a)));
    return {
      full: known.filter(v => !v.partial).length, total: list.length, union,      // full: quante varianti hanno l'elenco completo
      same: known.every(v => v.allergens.join() === known[0].allergens.join()),
      surgelato: list.some(v => v.surgelato), piccante: list.some(v => v.piccante),
      allVegan: list.every(v => v.dieta === "vegano"), someVegan: list.some(v => v.dieta === "vegano"),
      allVeg: list.every(v => v.dieta), someVeg: list.some(v => v.dieta)
    };
  }
  // Tocco su "chiedi al personale": WhatsApp con la domanda già scritta (in italiano: la legge il locale)
  function askLink(name, text) {
    const q = "Ciao! Vorrei sapere quali allergeni ci sono in: " + name + (LINGUE_IT[LANG] ? ` (lingua: ${LINGUE_IT[LANG]})` : "");
    return h("a", { class: "al-ask", target: "_blank", rel: "noopener noreferrer",
      href: `https://api.whatsapp.com/send?phone=${CONFIG.whatsappNumber}&text=${encodeURIComponent(q)}` }, text);
  }
  // Riga "Allergeni" con le icone, per schede e finestra prodotto
  function allergenLine(sm, cls, name) {
    if (!sm.full && !sm.union.length) return h("p", { class: cls }, askLink(name, "Allergeni: chiedi al personale prima di ordinare"));
    const label = tr(sm.same ? "Allergeni" : "Allergeni, secondo la scelta");
    const tail = sm.full === sm.total ? null
      : h("span", { class: "al-note" }, askLink(name, sm.full ? "per alcune varianti chiedi al personale" : "può contenerne altri: chiedi al personale"));
    if (!sm.union.length) return h("p", { class: cls }, h("span", { class: "al-label", text: tr("Allergeni") + ": " }), "nessuno dei 14 principali", tail);
    return h("p", { class: cls },
      h("span", { class: "al-label", text: label + ": " }),
      sm.union.map(a => h("span", { class: "al-chip" }, h("span", { "aria-hidden": "true", text: ALLERGEN_ICONS[a] || "•" }), alName(a))),
      tail);
  }
  function infoTags(sm) {
    return [
      sm.allVegan ? h("span", { class: "tag tag-veg", text: "🌱 Vegano" })
        : sm.someVegan ? h("span", { class: "tag tag-veg", text: "🌱 Anche vegano" }) : null,
      !sm.someVegan && sm.allVeg ? h("span", { class: "tag tag-veg", text: "🥕 Vegetariano" })
        : !sm.allVegan && sm.someVeg && !sm.someVegan ? h("span", { class: "tag tag-veg", text: "🥕 Anche vegetariano" }) : null,
      sm.piccante ? h("span", { class: "tag tag-hot", text: "🌶️ Piccante" }) : null,
      sm.surgelato ? h("span", { class: "tag tag-cold", title: "Alcuni ingredienti possono essere surgelati o abbattuti", text: "❄️ Può essere surgelato" }) : null
    ];
  }

  // ----- Finestra prodotto: varianti, scelta, togli e aggiungi -----
  const prod = { sec: null, item: null, opt: null, choice: "", removed: new Set(), added: new Set(), extras: [], qty: 1 };

  function openProduct(sec, item) {
    prod.sec = sec;
    prod.item = item;
    const b0 = baseOption(item);
    prod.opt = b0 && optSoldOut(sec.id, item, b0) ? (item.options.find(o => !optSoldOut(sec.id, item, o)) || b0) : b0;
    prod.choice = "";
    prod.removed = new Set();
    prod.added = new Set();
    prod.extras = extrasDefault(extrasSpec(item, prod.opt));
    prod.qty = 1;
    $("toast").classList.remove("show");
    $("prodTitle").textContent = tr("Scegli e personalizza");
    renderProductBody();
    openDialog($("prodDialog"));
    $("prodDialog").querySelector(".sheet-inner").scrollTop = 0;
    watchStickyHero();
  }

  // La finestra si costruisce una volta all'apertura; scegliendo una variante
  // si aggiorna solo la parte che dipende da lei, senza scatti né salti.
  function renderProductBody() {
    const { item } = prod;
    const base = baseOption(item);
    const blocks = [];

    // Riquadro in rilievo: altezza fissa, resta agganciato in alto
    blocks.push(h("div", { class: "prod-hero-sentinel", id: "prodHeroSentinel", "aria-hidden": "true" }));
    blocks.push(h("div", { class: "prod-hero", id: "prodHero" },
      h("div", { class: "prod-hero-text" },
        h("p", { class: "prod-hero-name", text: item.name }),
        item.options ? h("p", { class: "prod-hero-sub", id: "prodHeroSub" }) : null
      ),
      h("span", { class: "prod-hero-price", id: "prodHeroPrice", "aria-live": "polite" })
    ));
    if (item.desc) blocks.push(h("p", { class: "prod-desc", text: item.desc }));

    // Varianti come aggiunte rispetto alla base
    if (item.options && item.options.length > 1) {
      const others = item.options.filter(o => o !== base);
      const delta = (o) => o.price > base.price ? "+" + eur(o.price - base.price).slice(2) + "€" : tr("stesso prezzo");
      blocks.push(h("div", { class: "form-block" },
        h("h4", { class: "block-title", text: tr("Varianti · base: {x}", { x: tr(base.name) + " " + eur(base.price) }) }),
        h("div", { class: "opt-list", role: "group", "aria-label": tr("Varianti di {x}", { x: tr(item.name) }) }, others.map(o =>
          h("button", { type: "button", class: "opt-row" + (optSoldOut(prod.sec.id, item, o) ? " is-soldout" : ""), "aria-pressed": String(o === prod.opt), dataset: { opt: o.name },
            disabled: optSoldOut(prod.sec.id, item, o),
            onclick: () => selectOption(prod.opt === o && !optSoldOut(prod.sec.id, item, base) ? base : o) },   // un secondo tocco torna alla base
            h("span", { class: "opt-text" },
              h("span", { class: "opt-name" }, o.name, o.alcol ? h("span", { class: "tag tag-18 tag-inline", text: "18+" }) : null),
              o.desc ? h("span", { class: "opt-desc", text: o.desc }) : null),
            h("span", { class: "opt-price", text: optSoldOut(prod.sec.id, item, o) ? "Esaurito" : delta(o) })
          )
        ))
      ));
    }

    blocks.push(h("div", { id: "prodDynamic" }));
    $("prodBody").replaceChildren(...blocks);
    renderProductDynamic(false);
    updateProductFooter();
  }

  function selectOption(o) {
    if (prod.opt === o) return;
    const oldSpec = extrasSpec(prod.item, prod.opt);
    prod.opt = o;
    prod.choice = "";
    prod.removed = new Set();
    const newSpec = extrasSpec(prod.item, o);
    if (newSpec !== oldSpec) prod.extras = extrasNorm(newSpec, prod.extras) || extrasDefault(newSpec);
    $("prodBody").querySelectorAll(".opt-row").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.opt === o.name)));
    renderProductDynamic(true);
    updateProductFooter();
  }

  // Parte che cambia con la variante: gusto/sciroppo, togli, aggiungi
  function renderProductDynamic(animate) {
    const { sec, item, opt } = prod;
    const blocks = [];

    const spec = choiceSpec(item, opt);
    if (spec) {
      blocks.push(h("div", { class: "form-block" },
        h("h4", { class: "block-title", text: trLabel(spec.label) + " *" }),
        h("div", { class: "ing-grid flat", role: "group", "aria-label": trLabel(spec.label) }, spec.values.map(v =>
          h("button", { type: "button", class: "ing-chip choice", "aria-pressed": String(prod.choice === v), dataset: { choice: v },
            onclick: () => {
              prod.choice = v;
              $("prodBody").querySelectorAll("[data-choice]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.choice === v)));
              updateProductFooter();
            } }, v)
        ))
      ));
    }

    const xs = extrasSpec(item, opt);
    if (xs) xs.forEach((g, gi) => {
      blocks.push(h("div", { class: "form-block" },
        h("h4", { class: "block-title", text: trLabel(g.label) }),
        h("div", { class: "ing-grid flat", role: "group", "aria-label": trLabel(g.label) }, g.values.map(v =>
          h("button", { type: "button", class: "ing-chip choice" + (extraSoldOut(g, v.name) ? " is-soldout" : ""), "aria-pressed": String(prod.extras[gi] === v.name), dataset: { extra: gi + ":" + v.name },
            disabled: extraSoldOut(g, v.name), title: extraSoldOut(g, v.name) ? "Esaurito" : null,
            onclick: (e) => {
              prod.extras[gi] = v.name;
              e.currentTarget.parentNode.querySelectorAll("[data-extra]").forEach(b => b.setAttribute("aria-pressed", String(b === e.currentTarget)));
              updateProductFooter();
            } }, v.name, extraSoldOut(g, v.name) ? h("span", { class: "sup", text: "(esaurito)" })
              : v.add ? h("span", { class: "sup", text: "(+" + eur(v.add).slice(2) + "€)" }) : null)
        ))
      ));
    });

    const ings = ingredientsOf(sec, item, opt);
    if (ings) {
      blocks.push(h("div", { class: "form-block" },
        h("h4", { class: "block-title", text: "➖ Tocca per togliere (gratis)" }),
        h("div", { class: "ing-grid flat" }, ings.map(ing =>
          h("button", { type: "button", class: "ing-chip keep", "aria-pressed": "true", "aria-label": tr("Togli {x}", { x: tr(ing) }),
            onclick: (e) => {
              const b = e.currentTarget;
              if (prod.removed.has(ing)) prod.removed.delete(ing); else prod.removed.add(ing);
              b.setAttribute("aria-pressed", String(!prod.removed.has(ing)));
              b.setAttribute("aria-label", tr(prod.removed.has(ing) ? "Rimetti {x}" : "Togli {x}", { x: tr(ing) }));
              updateProductFooter();
            } }, ing)
        ))
      ));
    }

    if (sec.customAdd) {
      blocks.push(h("div", { class: "form-block" },
        h("h4", { class: "block-title", text: "➕ Aggiungi" }),
        ADDITION_GROUPS.map(g =>
          h("details", { class: "ing-group" },
            h("summary", null, h("h4", { text: g.label })),
            h("div", { class: "ing-grid" }, g.items.map(i =>
              h("button", { type: "button", class: "ing-chip" + (additionSoldOut(i) ? " is-soldout" : ""), "aria-pressed": String(prod.added.has(i)), disabled: additionSoldOut(i),
                onclick: (e) => {
                  const b = e.currentTarget;
                  if (prod.added.has(i)) prod.added.delete(i); else prod.added.add(i);
                  b.setAttribute("aria-pressed", String(prod.added.has(i)));
                  updateProductFooter();
                } }, i, h("span", { class: "sup", text: additionSoldOut(i) ? "(esaurito)" : additionCost(i) ? "(+" + eur(additionCost(i)).slice(2) + "€)" : "(gratis)" }))
            ))
          )
        )
      ));
    }

    if (item.alcol || (opt && opt.alcol)) blocks.push(h("p", { class: "dish-meta" }, h("span", { class: "tag tag-18", text: "18+ alcolico" })));
    blocks.push(h("div", { class: "prod-allergens", id: "prodAllergens", "aria-live": "polite" }));

    const box = $("prodDynamic");
    box.replaceChildren(...blocks);
    if (animate) replayAnimation(box, "swap");
  }

  // Agganciato in alto cambia solo l'ombra: nessun cambio di misura
  function watchStickyHero() {
    if (prod.io) prod.io.disconnect();
    const dlg = $("prodDialog");
    const scroller = dlg.querySelector(".sheet-inner");
    const head = dlg.querySelector(".modal-head");
    const headH = head ? head.offsetHeight : 0;
    dlg.style.setProperty("--prod-head-h", headH + "px");
    const hero = $("prodHero");
    const sentinel = $("prodHeroSentinel");
    if (!("IntersectionObserver" in window) || !hero || !sentinel) return;
    prod.io = new IntersectionObserver(([e]) => {
      hero.classList.toggle("is-stuck", !e.isIntersecting);
    }, { root: scroller, rootMargin: `-${headH + 1}px 0px 0px 0px`, threshold: 0 });
    prod.io.observe(sentinel);
  }

  function productUnitPrice() {
    const base = prod.opt ? prod.opt.price : prod.item.price;
    return round2(base + [...prod.added].reduce((s, a) => s + additionCost(a), 0) + extrasCost(extrasSpec(prod.item, prod.opt), prod.extras));
  }

  function renderProdAllergens() {
    const box = $("prodAllergens");
    if (!box) return;
    const { item, opt, choice } = prod;
    const spec = choiceSpec(item, opt);
    const list = (spec && !choice ? spec.values : [choice]).map(c => Object.assign({ opt, choice: c }, withAdded(withSwaps(infoFor(item, opt, c), extrasSpec(item, opt), prod.extras), prod.added)));
    const sm = summaryOf(list);
    const tags = infoTags(sm).filter(Boolean);
    box.replaceChildren(...[allergenLine(sm, "dish-allergens", item.name + (opt ? " · " + opt.name : "")), tags.length ? h("p", { class: "dish-meta" }, tags) : null].filter(Boolean));
  }

  function updateProductFooter(errorMsg) {
    renderProdAllergens();
    const heroPrice = $("prodHeroPrice");
    if (heroPrice) {
      const txt = eur(productUnitPrice());
      if (heroPrice.textContent && heroPrice.textContent !== txt) replayAnimation(heroPrice, "pulse");
      $("prodQty") && prod.qty !== Number($("prodQty").textContent) && replayAnimation($("prodQty"), "pop");
      heroPrice.textContent = txt;
      const sub = $("prodHeroSub");
      if (prod.opt) sub.textContent = tr(prod.opt.name);
    }
    $("prodQty").textContent = prod.qty;
    $("prodMinus").disabled = prod.qty <= 1;
    $("prodPlus").disabled = prod.qty >= MAX_QTY;
    $("prodConfirm").textContent = tr("Aggiungi") + " · " + eur(productUnitPrice() * prod.qty);
    const sum = $("prodSummary");
    sum.classList.toggle("is-error", !!errorMsg);
    if (errorMsg) { sum.textContent = tr(errorMsg); sum.hidden = false; return; }
    const parts = [];
    if (prod.opt) parts.push(tr(prod.opt.name));
    if (prod.choice) parts.push(tr(prod.choice));
    extrasRows(extrasSpec(prod.item, prod.opt), prod.extras, true).forEach(r => parts.push(low(r.label) + " " + r.value.replace(/ \(\+.*$/, "").replace(/^\p{Lu}(?=\p{Ll})/u, c => low(c))));
    if (prod.removed.size) parts.push(tr("senza {x}", { x: low([...prod.removed].map(i => tr(i)).join(", ")) }));
    if (prod.added.size) parts.push(tr("con aggiunta di {x}", { x: low([...prod.added].map(i => tr(i)).join(", ")) }));
    sum.textContent = parts.join(" · ");
    sum.hidden = parts.length === 0;
  }

  function confirmProduct() {
    if (optSoldOut(prod.sec.id, prod.item, prod.opt)) { updateProductFooter("Questa scelta oggi è esaurita."); return; }
    const xsc = extrasSpec(prod.item, prod.opt);
    if ((xsc && prod.extras.some((n, i) => extraSoldOut(xsc[i], n))) || [...prod.added].some(additionSoldOut)) { updateProductFooter("Una delle scelte oggi è esaurita."); return; }
    const spec = choiceSpec(prod.item, prod.opt);
    if (spec && !prod.choice) {
      updateProductFooter(tr("Scegli: {x}.", { x: low(trLabel(spec.label)) }));
      const first = $("prodBody").querySelector("[data-choice]");
      if (first) { first.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" }); first.focus({ preventScroll: true }); }
      return;
    }
    const ings = ingredientsOf(prod.sec, prod.item, prod.opt) || [];
    if (ings.length && prod.removed.size >= ings.length) {
      updateProductFooter("Lascia almeno un ingrediente.");
      return;
    }
    addMenuItem(prod.sec.id, prod.item, {
      option: prod.opt ? prod.opt.name : "",
      choice: prod.choice,
      removed: ings.filter(i => prod.removed.has(i)),
      added: [...prod.added],
      extras: extrasSpec(prod.item, prod.opt) ? prod.extras.slice() : []
    }, prod.qty);
    closeDialog($("prodDialog"));
  }

  const ALLERGEN_ICONS = {
    "Cereali contenenti glutine": "🌾", "Crostacei": "🦐", "Uova": "🥚", "Pesce": "🐟", "Arachidi": "🥜",
    "Soia": "🫘", "Latte": "🥛", "Frutta a guscio": "🌰", "Sedano": "🥬", "Senape": "🟡",
    "Semi di sesamo": "⚪", "Anidride solforosa e solfiti": "🍷", "Lupini": "🫛", "Molluschi": "🦪"
  };

  function renderAllergenInfo() {
    $("allergenInfo").replaceChildren(
      h("p", null, "I nostri piatti possono contenere questi allergeni (Reg. UE 1169/2011):"),
      h("ul", { class: "allergen-list" }, EU_ALLERGENS.map((a, i) => h("li", null, h("span", { class: "al-ico", "aria-hidden": "true", text: ALLERGEN_ICONS[a] || "•" }), a))),
      h("p", null, "Gli allergeni di ogni prodotto vengono dal menu del locale. Dove leggi \"può contenerne altri\" l'elenco non è completo: vedi solo quelli evidenti dagli ingredienti. Le poké di \"Crea il tuo Blend\" possono contenere tutti i 14 allergeni. Se un prodotto dice \"chiedi al personale\", o se hai un'allergia grave, contattaci prima di ordinare. Nel carrello puoi sempre indicare allergie e intolleranze."),
      h("p", { class: "al-legend" }, "❄️ Alcuni prodotti possono essere surgelati o abbattuti all'origine."),
      h("div", { class: "contact-actions" }, h("a", { class: "contact-btn", href: "https://wa.me/" + CONFIG.whatsappNumber, target: "_blank", rel: "noopener noreferrer" }, "💬 Scrivici su WhatsApp"))
    );
  }

  // ===================================================================
  //  NAVIGAZIONE
  // ===================================================================
  function renderNav() {
    const cats = [{ id: "sec-crea-blend", title: "🥗 Crea il tuo Blend" }]
      .concat(MENU_SECTIONS.map(s => ({ id: "sec-" + s.id, title: s.title })))
      .concat([{ id: "sec-allergeni", title: "⚠️ Allergeni" }, { id: "sec-contatti", title: "📍 Dove siamo" }]);

    $("catNav").replaceChildren(...cats.map((c, i) =>
      h("button", {
        type: "button", class: "cat-btn", "aria-current": i === 0 ? "true" : "false",
        dataset: { target: c.id }, onclick: () => {
          $(c.id).scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
          setActiveNav(c.id);
        }
      }, c.title)
    ));

    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver(entries => {
        const visible = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActiveNav(visible[0].target.id);
      }, { rootMargin: "-160px 0px -55% 0px" });
      cats.forEach(c => { const el = $(c.id); if (el) io.observe(el); });
    }
  }

  let activeNavId = "";
  function setActiveNav(id) {
    if (id === activeNavId) return;
    activeNavId = id;
    document.querySelectorAll(".cat-btn").forEach(b => {
      const on = b.dataset.target === id;
      b.setAttribute("aria-current", String(on));
      if (on) {
        const nav = $("catNav");
        const left = b.offsetLeft - (nav.clientWidth - b.clientWidth) / 2;
        nav.scrollTo({ left, behavior: reduceMotion ? "auto" : "smooth" });
      }
    });
  }

  function setupReveal() {
    const els = document.querySelectorAll(".reveal");
    if (reduceMotion || !("IntersectionObserver" in window)) {
      els.forEach(el => el.classList.add("is-in"));
      return;
    }
    const io = new IntersectionObserver(entries => {
      entries.filter(e => e.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left)
        .forEach((e, i) => {
          e.target.style.transitionDelay = Math.min(i, 5) * 70 + "ms";   // uno dopo l'altro
          e.target.addEventListener("transitionend", () => { e.target.style.transitionDelay = ""; }, { once: true });
          e.target.classList.add("is-in");
          io.unobserve(e.target);
        });
    }, { rootMargin: "0px 0px -6% 0px" });
    els.forEach(el => io.observe(el));
  }

  // ===================================================================
  //  CARRELLO
  // ===================================================================
  // Titolo e dettagli in italiano (messaggio e scontrino); con "shown" nella lingua del cliente (schermo)
  function itemTitle(it, shown) {
    const x = shown ? tr : String;
    if (it.type === "poke") return `${x("Poké personalizzata")} (${x(it.size)})`;
    return it.option ? `${x(it.name)} · ${x(it.option)}` : x(it.name);
  }

  function menuDetails(it, shown) {
    const x = shown ? (v) => tr(v) : String, xl = shown ? trLabel : String;
    const rows = [];
    if (it.choice) {
      const item = findMenuItem(it.sec, it.name);
      const spec = item ? choiceSpec(item, optionOf(item, it.option)) : null;
      rows.push({ label: xl(spec ? spec.label : "Scelta"), value: x(it.choice) });
    }
    {
      const item = findMenuItem(it.sec, it.name);
      const spec = item ? extrasSpec(item, optionOf(item, it.option)) : null;
      if (spec && Array.isArray(it.extras)) rows.push(...extrasRows(spec, it.extras, shown));
    }
    if (it.removed && it.removed.length) rows.push({ label: x("Senza"), value: it.removed.map(x).join(", ") });
    if (it.added && it.added.length) rows.push({ label: x("Aggiunte"), value: it.added.map(a => `${x(a)} (+${eur(additionCost(a)).slice(2)}€)`).join(", ") });
    return rows;
  }

  function pokeDetails(it) {
    const rows = [{ label: tr("Posate"), value: tr(it.cutlery === "Nessuna" ? "Niente, grazie" : it.cutlery) }];
    POKE_SUMMARY_ORDER.forEach(key => {
      const g = POKE_DATA.find(x => x.key === key);
      if (it.selected[key] && it.selected[key].length) rows.push({ label: tr(g.waLabel), value: it.selected[key].map(i => tr(i)).join(", ") });
    });
    return rows;
  }

  // La barra in basso è sempre visibile; il contenuto della finestra si prepara solo quando si apre (o se è già aperta),
  // così aggiungere un prodotto resta leggero anche con il carrello pieno
  function renderCart(opening) {
    const t = getTotals();
    renderCartBar(t);
    if (opening || $("cartDialog").open) renderCartDialog(t);
    renderReorder();
  }

  function renderCartBar(t) {
    const bar = $("cartBar");
    bar.hidden = t.qty === 0;
    const countEl = $("cartCount");
    if (countEl.textContent !== String(t.qty)) {
      countEl.textContent = t.qty;
      replayAnimation(countEl, "pop");
    }
    $("cartBarTotal").textContent = eur(t.total);
    bar.setAttribute("aria-label", tr("Apri il carrello: {n} prodotti, totale {x}", { n: t.qty, x: eur(t.total) }));
  }

  function cartRow(it) {
    const unit = unitPrice(it);
    const title = itemTitle(it, true);
    const rows = it.type === "poke" ? pokeDetails(it) : menuDetails(it, true);
    return h("div", { class: "cart-item", dataset: { id: it.id } },
      h("div", { class: "cart-item-info" },
        h("strong", { text: title }),
        isSoldOut(it) ? h("span", { class: "soldout-note", text: "Esaurito: toglilo dal carrello" }) : null,
        h("span", { class: "cart-item-price", text: it.qty > 1 ? `${it.qty} × ${eur(unit)} = ${eur(unit * it.qty)}` : eur(unit) }),
        rows.length ? h("ul", { class: "poke-cart-list" }, rows.map(d => h("li", null, h("b", { text: d.label + ": " }), d.value))) : null
      ),
      h("div", { class: "qty-ctrl" },
        h("button", { type: "button", class: "qty-btn", "aria-label": tr("Togli uno: {x}", { x: title }), onclick: () => changeQty(it.id, -1) }, "−"),
        h("output", { "aria-live": "polite", class: bumpQty === it.id ? "pop" : null, text: it.qty }),
        h("button", { type: "button", class: "qty-btn", "aria-label": tr("Aggiungi uno: {x}", { x: title }), onclick: () => changeQty(it.id, 1), disabled: it.qty >= MAX_QTY }, "+")
      )
    );
  }

  function renderCartDialog(t) {
    $("cartItemsList").replaceChildren(...(state.cart.length ? state.cart.map(cartRow) : [h("p", { class: "cart-empty", text: "Il carrello è vuoto." })]));
    bumpQty = null;

    // Riepilogo
    $("sumSubtotal").textContent = eur(t.subtotal);
    const totEl = $("modalTotal");
    if (totEl.textContent && totEl.textContent !== eur(t.total)) replayAnimation(totEl, "pulse");
    $("eatInRow").hidden = t.eatIn === 0;
    $("eatInLabel").textContent = tr("Consumo al tavolo") + ` (${t.pokeQty} poké × ${eur(CONFIG.eatInFeePerPoke)})`;
    $("sumEatIn").textContent = eur(t.eatIn);
    $("deliveryFeeRow").hidden = t.delivery === 0;
    $("sumDelivery").textContent = eur(t.delivery);
    $("piccininoFeeRow").hidden = t.piccinino === 0;
    $("sumPiccinino").textContent = eur(t.piccinino);
    $("modalTotal").textContent = eur(t.total);

    // Ordine minimo per la consegna
    const minHint = $("minOrderHint");
    if (state.mode === "domicilio" && CONFIG.deliveryMinOrder > 0) {
      const missing = round2(CONFIG.deliveryMinOrder - t.subtotal);
      minHint.textContent = missing > 0
        ? tr("Ordine minimo per la consegna: {x}. Mancano {y}.", { x: eur(CONFIG.deliveryMinOrder), y: eur(missing) })
        : tr("Ordine minimo per la consegna raggiunto ({x}).", { x: eur(CONFIG.deliveryMinOrder) });
      minHint.hidden = false;
    } else {
      minHint.hidden = true;
    }

    $("ageRow").hidden = !cartHasAlcohol();
    updateSubmitLabel();
    renderCash();                          // il totale è cambiato: cambiano i tagli possibili
    tidyErrors();
  }

  let bumpQty = null;

  function changeQty(id, delta) {
    const it = state.cart.find(c => c.id === id);
    if (!it) return;
    if (delta > 0 && !roomFor(delta)) return;
    if (it.qty + delta <= 0) {
      const row = [...$("cartItemsList").children].find(el => el.dataset.id === id);
      if (row && !reduceMotion) {
        if (row.classList.contains("leaving")) return;
        // il riquadro si richiude dolcemente prima di sparire
        row.style.height = row.offsetHeight + "px";
        void row.offsetHeight;
        row.classList.add("leaving");
        setTimeout(() => finishChangeQty(it, delta), 300);
        return;
      }
    }
    bumpQty = id;
    finishChangeQty(it, delta);
  }

  function finishChangeQty(it, delta) {
    const rowOf = (id) => [...$("cartItemsList").children].find(el => el.dataset.id === id);
    const focused = rowOf(it.id) && rowOf(it.id).contains(document.activeElement);
    it.qty = Math.min(MAX_QTY, it.qty + delta);
    if (it.qty <= 0) state.cart = state.cart.filter(c => c !== it);
    renderCart();
    saveState();
    if (focused && rowOf(it.id)) {                        // l'elenco si ridisegna: chi usa la tastiera resta sullo stesso tasto
      const [less, more] = rowOf(it.id).querySelectorAll(".qty-btn");
      (delta > 0 && !more.disabled ? more : less).focus({ preventScroll: true });
    }
    if (!state.cart.length) {
      closeDialog($("cartDialog"));
      showToast("Carrello svuotato");
    }
  }

  // ===================================================================
  //  FINESTRE
  // ===================================================================
  function openDialog(dlg) {
    dlg.classList.remove("closing");
    dlg._opener = document.activeElement;
    if (dlg.open) return;
    if (typeof dlg.showModal === "function") dlg.showModal();
    else dlg.setAttribute("open", "");
  }

  function closeDialogNow(dlg) {
    dlg.classList.remove("closing");
    if (!dlg.open) return;
    if (typeof dlg.close === "function") dlg.close();
    else { dlg.removeAttribute("open"); dlg.dispatchEvent(new Event("close")); }
  }

  function closeDialog(dlg) {
    if (!dlg.open || dlg.classList.contains("closing")) return;
    if (reduceMotion) { closeDialogNow(dlg); return; }
    dlg.classList.add("closing");
    setTimeout(() => { if (dlg.classList.contains("closing")) closeDialogNow(dlg); }, DIALOG_OUT_MS);   // se intanto è stata riaperta, resta aperta
  }
  const DIALOG_OUT_MS = 260;
  const isLeaving = (dlg) => !dlg.open || dlg.classList.contains("closing");      // un doppio tocco non apre WhatsApp due volte

  function setupDialogs() {
    document.querySelectorAll("dialog").forEach(dlg => {
      dlg.addEventListener("click", e => { if (e.target === dlg) closeDialog(dlg); }); // tocco sullo sfondo
      dlg.addEventListener("cancel", e => { e.preventDefault(); closeDialog(dlg); });      // tasto Esc
      dlg.addEventListener("close", () => {
        if (dlg.contains($("toast"))) document.body.append($("toast"));
        const back = dlg._opener;
        if (back && document.contains(back) && typeof back.focus === "function") back.focus();
      });
      dlg.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => closeDialog(dlg)));
    });
    // Delega: funziona anche per i pulsanti creati dopo (es. nel piè di pagina)
    document.addEventListener("click", e => {
      const b = e.target.closest("[data-open-privacy]");
      if (!b) return;
      e.preventDefault();
      if (!$("privacyText").childElementCount) renderPrivacy();        // si scrive la prima volta che serve
      openDialog($("privacyDialog"));
    });
  }

  function openCart() {
    $("toast").classList.remove("show");
    refreshSoldOut(30000);                                 // pagina aperta da un po': si ricontrolla cosa è esaurito o fermo
    renderCart(true);
    updateTimeUI();
    openDialog($("cartDialog"));
  }

  // ===================================================================
  //  MODULO D'ORDINE
  // ===================================================================
  const radioValue = (name) => (document.querySelector(`input[name="${name}"]:checked`) || {}).value || "";

  function updateTimeUI() {
    const wantsTime = radioValue("when") === "time";
    const timeInput = $("custTime");
    timeInput.hidden = !wantsTime;
    tidyErrors();
    const hint = $("hoursHint");
    if (CONFIG.hours.enabled) {
      hint.textContent = tr("Orari di oggi: {x}.", { x: todayHoursText() });
      hint.hidden = false;
    } else {
      hint.hidden = true;
    }
  }

  // Chi usa il sito in un'altra lingua tocca gli allergeni nella sua lingua: al locale arrivano in italiano
  const allergyPicks = new Set();
  function setupAllergyPicks() {
    const box = $("allergyPicks");
    if (!box || LANG === "it") return;
    box.replaceChildren(...EU_ALLERGENS.map(a => h("button", {
      type: "button", class: "ing-chip", "aria-pressed": "false", dataset: { allergen: a },
      onclick: (e) => {
        if (allergyPicks.has(a)) allergyPicks.delete(a); else allergyPicks.add(a);
        e.currentTarget.setAttribute("aria-pressed", String(allergyPicks.has(a)));
        markInvalid($("custAllergies"), false);
      } }, (ALLERGEN_ICONS[a] || "•") + " " + alName(a))));
  }
  function allergyText() {
    return [EU_ALLERGENS.filter(a => allergyPicks.has(a)).map(alShort).join(", "), clean($("custAllergies").value, 200)].filter(Boolean).join(" · ");
  }

  function updateAllergyUI() {
    const yes = radioValue("allergy") === "yes";
    $("allergyPicks").hidden = !yes || LANG === "it";
    $("custAllergies").hidden = !yes;
    $("healthConsentRow").hidden = !yes;
    tidyErrors();
  }

  function setupZones() {
    if (!CONFIG.deliveryZones.length) return;
    $("zoneField").hidden = false;
    $("custZone").replaceChildren(
      h("option", { value: "", text: "Scegli la zona" }),
      ...CONFIG.deliveryZones.map(z => h("option", { value: z, text: z }))
    );
  }

  function markInvalid(el, bad) {
    if (!el) return;
    if (el.type === "checkbox") el.closest(".check-row").classList.toggle("invalid", bad);
    if (bad) { el.setAttribute("aria-invalid", "true"); return; }
    el.removeAttribute("aria-invalid");
    fieldErrors().filter(p => p.dataset.for === errorKey(el)).forEach(p => dropError(p));
  }

  // Il motivo dell'errore si legge accanto al campo da sistemare, oltre che nel riepilogo in fondo
  const fieldErrors = () => [...document.querySelectorAll("#checkoutForm .field-error")];
  const errorKey = (el) => el.type === "radio" ? el.name : el.id;
  const errorOwner = (p) => document.getElementById(p.dataset.for) || document.querySelector(`input[name="${p.dataset.for}"]`);
  function dropError(p) {
    const el = errorOwner(p);
    if (el) el.removeAttribute("aria-describedby");
    p.remove();
  }
  function showFieldErrors(errors) {
    fieldErrors().forEach(dropError);
    errors.filter(e => e.el).forEach(({ el, msg }) => {
      const p = h("p", { class: "field-error", id: "err-" + errorKey(el), dataset: { for: errorKey(el) }, text: msg });
      if (el.type === "radio") el.closest(".radio-row").before(p);
      else (el.closest(".check-row") || el).after(p);
      el.setAttribute("aria-describedby", p.id);
    });
  }
  // Campo che non si vede più (es. si passa da consegna ad asporto): sparisce anche il suo avviso
  const tidyErrors = () => fieldErrors().filter(p => { const el = errorOwner(p); return !el || el.closest("[hidden]"); }).forEach(dropError);

  function validateCheckout() {
    const errors = [];
    const fail = (el, msg) => { errors.push({ el, msg }); markInvalid(el, true); };
    document.querySelectorAll("#checkoutForm [aria-invalid]").forEach(el => markInvalid(el, false));

    const t = getTotals();
    if (!t.qty) errors.push({ el: null, msg: "Il carrello è vuoto." });
    if (state.cart.some(isSoldOut)) errors.push({ el: null, msg: "Nel carrello c'è un prodotto esaurito: toglilo per continuare." });
    if (t.qty > MAX_TOTAL_QTY) errors.push({ el: null, msg: tr("Massimo {n} pezzi per ordine: togli qualcosa o chiama il locale.", { n: MAX_TOTAL_QTY }) });

    const name = $("custName");
    if (clean(name.value, 60).length < 2) fail(name, "Inserisci nome e cognome.");

    if (state.mode === "piccinino" && !clean($("custTable").value, 10)) fail($("custTable"), "Scrivi a quale tavolo sei al Piccinino.");

    if (state.mode === "domicilio") {
      if (CONFIG.deliveryZones.length && !$("custZone").value) fail($("custZone"), "Scegli la zona di consegna.");
      const addr = $("custAddress");
      if (clean(addr.value, 120).length < 5) fail(addr, "Inserisci l'indirizzo di consegna completo.");
      if (CONFIG.deliveryMinOrder > 0 && t.subtotal < CONFIG.deliveryMinOrder) {
        errors.push({ el: null, msg: tr("Per la consegna serve un ordine minimo di {x}.", { x: eur(CONFIG.deliveryMinOrder) }) });
      }
    }

    const now = new Date();
    const nowMin = minutesOf(now);
    if (radioValue("when") === "time") {
      const ti = $("custTime");
      const min = parseHM(ti.value);
      if (min == null) fail(ti, "Scegli l'orario che preferisci.");
      else if (min < nowMin + 10) fail(ti, "L'orario scelto è già passato o troppo vicino: scegline uno più avanti.");
      else if (CONFIG.hours.enabled && !isOpenAt(min, now)) fail(ti, tr("A quell'orario siamo chiusi. Orari di oggi: {x}.", { x: todayHoursText() }));
    } else if (CONFIG.hours.enabled && !isOpenAt(nowMin, now)) {
      errors.push({ el: document.querySelector('input[name="when"][value="time"]'),
        msg: hasLaterSlotToday() ? tr("Ora siamo chiusi: scegli un orario di apertura di oggi ({x}).", { x: todayHoursText() }) : "Per oggi siamo chiusi." });
    }

    const allergy = radioValue("allergy");
    if (!allergy) {
      errors.push({ el: document.querySelector('input[name="allergy"]'), msg: "Indica se hai allergie o intolleranze." });
      $("allergyBlock").querySelectorAll("input[type=radio]").forEach(r => r.setAttribute("aria-invalid", "true"));
    } else if (allergy === "yes") {
      const ta = $("custAllergies");
      if (!allergyPicks.size && clean(ta.value, 200).length < 2) fail(ta, "Scrivi quali allergie o intolleranze hai.");
      if (!$("healthConsent").checked) fail($("healthConsent"), "Serve il consenso per usare le informazioni sulle allergie.");
    }

    const pay = radioValue("payment");
    const email = $("custEmail").value.trim();
    if (isOnline() && (email.length > 50 || !EMAIL_RE.test(email))) {
      fail($("custEmail"), "Per il pagamento online serve un'email valida (per la ricevuta della banca).");
    }
    if (state.mode === "piccinino") { /* si paga al Piccinino: niente da scegliere */ }
    else if (!pay) {
      errors.push({ el: document.querySelector('input[name="payment"]'), msg: "Scegli come vuoi pagare." });
      document.querySelectorAll('input[name="payment"]').forEach(r => r.setAttribute("aria-invalid", "true"));
    } else if (cashNeeded() && cashPick === null) {
      fail($("cashPicks"), "Scegli con quale banconota paghi: serve al rider per portare il resto giusto.");
    } else if (cashNeeded() && cashPick === "altro") {
      const cash = parseCash($("custCash").value);
      if (cash == null) fail($("custCash"), "Scrivi con quanto paghi solo in numeri, es. 40.");
      else if (cash < t.total) fail($("custCash"), tr("La cifra con cui paghi deve coprire il totale ({x}).", { x: eur(t.total) }));
    }

    if (cartHasAlcohol() && !$("ageConfirm").checked) fail($("ageConfirm"), "L'ordine contiene alcolici: conferma di essere maggiorenne.");
    if (!$("privacyConfirm").checked) fail($("privacyConfirm"), "Conferma di aver letto l'informativa privacy.");

    return errors;
  }

  // ----- Pagamento -----
  function parseCash(v) {
    const n = Number(String(v).replace(/[€\s]/g, "").replace(",", "."));
    return Number.isFinite(n) && n > 0 && n < 10000 ? round2(n) : null;
  }

  // Contanti alla consegna: si sceglie per forza con quale banconota si paga, così il rider parte con il resto giusto.
  // Si propongono solo i tagli che coprono il totale. cashPick: null, "esatta", "altro" oppure il taglio (es. 50).
  const BANKNOTES = [5, 10, 20, 50, 100];
  let cashPick = null;
  const cashNeeded = () => state.mode === "domicilio" && radioValue("payment") === "contanti";
  const cashAmount = () => cashPick === "altro" ? parseCash($("custCash").value) : typeof cashPick === "number" ? cashPick : null;
  function renderCash() {
    if (!$("cashPicks")) return;
    const need = cashNeeded(), total = getTotals().total;
    $("cashField").hidden = !need;
    if (!need) return;
    const notes = BANKNOTES.filter(n => n >= total);
    if (typeof cashPick === "number" && !notes.includes(cashPick)) cashPick = null;      // il totale è salito: si risceglie
    const choices = [["esatta", "Cifra esatta"], ...notes.map(n => [n, "€ " + n]), ["altro", "Altra cifra"]];
    const key = choices.map(c => c[0]).join();
    if ($("cashPicks").dataset.key !== key) {
      $("cashPicks").dataset.key = key;
      $("cashPicks").replaceChildren(...choices.map(([id, label]) => h("button", {
        type: "button", class: "ing-chip", dataset: { cash: String(id) },
        onclick: () => {
          cashPick = id;
          markInvalid($("cashPicks"), false);
          renderCash();
          if (id === "altro") $("custCash").focus();
        } }, label)));
    }
    $("cashPicks").querySelectorAll("[data-cash]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.cash === String(cashPick))));
    $("cashOther").hidden = cashPick !== "altro";
    const cash = cashAmount(), ok = cash != null && cash >= total;
    $("cashChange").hidden = !ok;
    $("cashChange").textContent = ok ? (cash > total ? tr("Il rider ti porta {x} di resto.", { x: eur(cash - total) }) : tr("Nessun resto da portare.")) : "";
  }

  const ONLINE = "online";
  const EMAIL_RE = /^[a-z0-9._%+-]{1,40}@[a-z0-9-]{1,40}(\.[a-z0-9-]{1,40}){0,3}\.[a-z]{2,10}$/i;
  const API = { crea: "/api/crea-pagamento", verifica: "/api/verifica-pagamento" };
  const BANK_PAGE = /^https:\/\/(ecomm\.sella\.it|sandbox\.gestpay\.net)\/pagam\/pagam\.aspx\?/;
  const SERVER_CODE = /^BL\d{4}-\d{4}-[A-Z2-9]{6}$/;
  function allPaymentMethods() {
    const list = CONFIG.paymentMethods.slice();
    if (CONFIG.onlinePayment.enabled) list.unshift({ id: ONLINE, label: CONFIG.onlinePayment.label, icon: CONFIG.onlinePayment.icon });
    return list;
  }
  const isOnline = () => state.mode !== "piccinino" && radioValue("payment") === ONLINE;

  function paymentText(total) {
    if (state.mode === "piccinino") return "al Piccinino";
    const m = allPaymentMethods().find(p => p.id === radioValue("payment"));
    if (!m) return "-";
    if (m.id === ONLINE) return "online (Banca Sella)";
    let txt = m.label + (state.mode === "domicilio" ? " alla consegna" : state.mode === "tavolo" ? " al tavolo o in cassa" : " al ritiro");
    if (cashNeeded()) {
      const cash = cashAmount();
      if (cashPick === "esatta") txt += " (cifra esatta, nessun resto)";
      else if (cash != null && cash >= total) txt += ` (paga con ${eur(cash)}, resto ${eur(cash - total)})`;
    }
    return txt;
  }

  function renderPayments() {
    $("paymentOptions").replaceChildren(...allPaymentMethods().map(p =>
      h("label", { class: "radio-row" },
        h("input", { type: "radio", name: "payment", value: p.id }),
        " " + p.icon + " " + tr(p.label))
    ));
    document.querySelectorAll('input[name="payment"]').forEach(r => r.addEventListener("change", () => {
      document.querySelectorAll('input[name="payment"]').forEach(x => markInvalid(x, false));
      updatePaymentUI();
      tidyErrors();
    }));
  }

  function updatePaymentUI() {
    const hints = {
      asporto: "Paghi in cassa quando ritiri l'ordine.",
      tavolo: "Paghi al tavolo o in cassa.",
      domicilio: "Paghi al rider alla consegna.",
      piccinino: "Paghi direttamente al Piccinino."
    };
    $("paymentOptions").hidden = state.mode === "piccinino";
    $("paymentHint").textContent = isOnline()
      ? tr("Paghi subito sulla pagina sicura di Banca Sella, poi invii l'ordine su WhatsApp. I dati della carta li vede solo la banca.")
      : tr(hints[state.mode]) + (CONFIG.onlinePayment.enabled ? "" : " " + tr("Non ti chiederemo mai i dati della carta."));
    renderCash();
    $("emailField").hidden = !isOnline();
    updateSubmitLabel();
  }

  function updateSubmitLabel() {
    const btn = $("submitBtn");
    if (!btn || btn.disabled) return;
    btn.textContent = isOnline()
      ? tr("Paga {x} e invia l'ordine", { x: eur(getTotals().total) })
      : tr("Invia l'ordine su WhatsApp");
  }

  function orderCode() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let rnd = "";
    try {
      const r = new Uint8Array(3);
      crypto.getRandomValues(r);
      rnd = Array.from(r, x => abc[x % abc.length]).join("");
    } catch (e) {
      rnd = Math.random().toString(36).slice(2, 5).toUpperCase();
    }
    return `BL${p(d.getDate())}${p(d.getMonth() + 1)}-${p(d.getHours())}${p(d.getMinutes())}-${rnd}`;
  }

  function buildMessage(code, payLine) {
    const t = getTotals();
    const now = new Date();
    const name = clean($("custName").value, 60);
    const lines = [];
    lines.push("🥗 *NUOVO ORDINE – BLEND MARINA DI PISA*");
    lines.push(`🧾 *Ordine:* ${code}`);
    lines.push(`📅 ${now.toLocaleDateString("it-IT")} ${now.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}`);
    lines.push("");
    lines.push(`👤 *Cliente:* ${name}`);
    if (LINGUE_IT[LANG]) lines.push(`🌍 *Lingua del cliente:* ${LINGUE_IT[LANG]}`);
    lines.push(`📦 *Modalità:* ${MODES[state.mode].wa || MODES[state.mode].label}`);
    if (state.mode === "tavolo" || state.mode === "piccinino") {
      const table = clean($("custTable").value, 10);
      if (table) lines.push(`🪑 *Tavolo:* ${table}`);
    }
    if (state.mode === "domicilio") {
      const zone = CONFIG.deliveryZones.length ? clean($("custZone").value, 60) : "";
      const addr = clean($("custAddress").value, 120);
      const bell = clean($("custBell").value, 60);
      lines.push(`📍 *Indirizzo:* ${addr}${zone ? " – " + zone : ""}`);
      if (bell) lines.push(`🔔 *Citofono/piano:* ${bell}`);
    }
    lines.push(`🕒 *Orario:* ${radioValue("when") === "time" ? $("custTime").value : "Prima possibile"}`);
    lines.push(`💳 *Pagamento:* ${payLine || paymentText(t.total)}`);
    lines.push(radioValue("allergy") === "yes"
      ? `⚠️ *ALLERGIE/INTOLLERANZE:* ${allergyText()}`
      : "✅ *Allergie:* nessuna dichiarata");
    const notes = clean($("custNotes").value, 300);
    if (notes) lines.push(`📝 *Note:* ${notes}`);
    if (cartHasAlcohol()) lines.push("🔞 *Contiene alcolici: verificare la maggiore età*");

    lines.push("");
    lines.push("*RIEPILOGO ORDINE:*");
    state.cart.forEach(it => {
      const unit = unitPrice(it);
      const title = itemTitle(it);
      lines.push(`• *${it.qty}x ${title}* — ${it.qty > 1 ? eur(unit) + " cad. = " : ""}${eur(unit * it.qty)}`);
      if (it.type === "poke") {
        lines.push(`   Posate: ${it.cutlery}`);
        POKE_WA_ORDER.forEach(key => {
          const chosen = it.selected[key] || [];
          if (!chosen.length) return;
          lines.push(`*${POKE_WA_HEAD[key]}*`);
          chosen.forEach(i => lines.push(`• ${i}`));             // un puntino per ingrediente
        });
        lines.push("");
      } else {
        menuDetails(it).forEach(d => lines.push(`   - ${d.label}: ${d.value}`));
      }
    });

    lines.push("");
    lines.push(`Subtotale: ${eur(t.subtotal)}`);
    if (t.eatIn > 0) lines.push(`🍽️ Consumo al tavolo (${t.pokeQty} poké): ${eur(t.eatIn)}`);
    if (t.delivery > 0) lines.push(`🛵 Consegna a domicilio: ${eur(t.delivery)}`);
    if (t.piccinino > 0) lines.push(`📍 Servizio al Piccinino: ${eur(t.piccinino)}`);
    lines.push(`💰 *TOTALE: ${eur(t.total)}*`);
    lines.push("_Totale calcolato dal sito: il locale conferma importo e orario rispondendo a questo messaggio._");
    return lines.join("\n");
  }

  // ----- Secondo messaggio, per il Piccinino: tavolo, prodotti e totale da incassare. Mai allergie o note. -----
  function piccininoMessage(code) {
    const t = getTotals();
    const lines = ["📍 *ORDINE BLEND PER IL PICCININO*", `🧾 *Ordine:* ${code}`, ""];
    lines.push(`🪑 *Tavolo:* ${clean($("custTable").value, 10)}`);
    lines.push(`👤 *Cliente:* ${clean($("custName").value, 60)}`);
    if (LINGUE_IT[LANG]) lines.push(`🌍 *Lingua del cliente:* ${LINGUE_IT[LANG]}`);
    lines.push(`🕒 *Orario:* ${radioValue("when") === "time" ? $("custTime").value : "Prima possibile"}`);
    if (cartHasAlcohol()) lines.push("🔞 *Contiene alcolici: verificare la maggiore età*");
    lines.push("", "*PRODOTTI:*");
    state.cart.forEach(it => lines.push(`• ${it.qty}x ${itemTitle(it)}${it.choice ? " · " + it.choice : ""}`));
    lines.push("", `💰 *DA INCASSARE: ${eur(t.total)}* (compresi ${eur(t.piccinino)} di servizio)`);
    lines.push("_Lo prepara il Blend, che conferma al cliente importo e orario. Il cliente paga al Piccinino._");
    return lines.join("\n");
  }
  // Se passando a WhatsApp il telefono chiude il sito, alla riapertura il secondo passo è ancora lì (per 30 minuti)
  const PIC_KEY = "blend-avviso-piccinino-v1";
  const savePic = (p) => { try { localStorage.setItem(PIC_KEY, JSON.stringify(p)); } catch (e) { /* niente */ } };
  const clearPic = () => { try { localStorage.removeItem(PIC_KEY); } catch (e) { /* niente */ } };
  function loadPic() {
    try {
      const p = JSON.parse(localStorage.getItem(PIC_KEY) || "null");
      if (!p) return null;
      if (!PICCININO_READY || typeof p.code !== "string" || typeof p.msg !== "string" || !(Date.now() - p.savedAt <= 30 * 60000)) { clearPic(); return null; }
      return p;
    } catch (e) { return null; }
  }
  function showPicDialog(p) {
    $("picCode").textContent = p.code;
    openDialog($("picDialog"));
  }
  function showSentDialog(code, two) {
    $("sentCode").textContent = code;
    $("sentTitle").textContent = tr(two ? "Hai inviato tutti e due i messaggi?" : "Hai inviato il messaggio?");
    $("sentYes").textContent = tr(two ? "Sì, inviati: svuota il carrello" : "Sì, l'ho inviato: svuota il carrello");
    openDialog($("sentDialog"));
  }
  function setupPicDialog() {
    $("picSend").addEventListener("click", () => {
      if (isLeaving($("picDialog"))) return;
      const p = loadPic();
      closeDialog($("picDialog"));
      if (!p) return;
      openWhatsApp(p.msg, CONFIG.piccininoNumber);
      clearPic();
      setTimeout(() => showSentDialog(p.code, true), DIALOG_OUT_MS + 40);
    });
    $("picBack").addEventListener("click", () => {
      clearPic();
      closeDialog($("picDialog"));
      setTimeout(openCart, DIALOG_OUT_MS + 40);
    });
  }

  // ----- Scontrino da stampare: PDF da 80 mm per la stampante termica del locale -----
  // Il link va in fondo al messaggio WhatsApp; il server ricalcola i prezzi e tiene lo scontrino 48 ore.
  // Il codice segreto del link nasce qui, così WhatsApp si apre subito senza aspettare il server.
  function cartForServer(withUnit) {
    return state.cart.map(it => Object.assign(it.type === "poke"
      ? { type: "poke", size: it.size, cutlery: it.cutlery, selected: it.selected, qty: it.qty }
      : { type: "menu", sec: it.sec, name: it.name, option: it.option || "", choice: it.choice || "", removed: it.removed || [], added: it.added || [], extras: it.extras || [], qty: it.qty },
      withUnit ? { unit: unitPrice(it) } : {}));
  }
  const TOKEN_ABC = "abcdefghijkmnpqrstuvwxyz23456789";      // 32 caratteri, senza l e o
  function receiptToken() {
    try {
      const r = new Uint8Array(20);
      crypto.getRandomValues(r);
      return Array.from(r, x => TOKEN_ABC[x & 31]).join("");
    } catch (e) { return null; }                               // niente numeri casuali sicuri: niente link
  }
  function receiptBody(code) {
    const t = getTotals();
    const dom = state.mode === "domicilio";
    return {
      code, mode: state.mode,
      name: clean($("custName").value, 60),
      table: state.mode === "tavolo" || state.mode === "piccinino" ? clean($("custTable").value, 10) : "",
      address: dom ? clean($("custAddress").value, 120) : "",
      zone: dom && CONFIG.deliveryZones.length ? clean($("custZone").value, 60) : "",
      bell: dom ? clean($("custBell").value, 60) : "",
      when: radioValue("when") === "time" ? $("custTime").value : "asap",
      payment: { method: state.mode === "piccinino" ? "" : radioValue("payment") || "", text: paymentText(t.total) },
      allergies: radioValue("allergy") === "yes" ? allergyText() : "",
      notes: clean($("custNotes").value, 300),
      alcohol: cartHasAlcohol(),
      clientTotal: t.total,
      cart: cartForServer(true)
    };
  }
  // Invia lo scontrino al server senza aspettare la risposta; restituisce il codice del link, o null.
  // Se in quel momento manca la rete si riprova da soli, finché la pagina resta aperta: il link è già nel messaggio, e
  // senza scontrino il locale troverebbe "non disponibile".
  const RECEIPT_RETRY_MS = [1500, 4000, 10000, 30000, 60000, 120000];      // poi solo quando torna la rete o si riapre la pagina
  const RECEIPT_GIVE_UP_MS = 30 * 60000;
  function sendReceipt(body) {
    if (CONFIG.demo || location.protocol === "file:") return null;
    const token = receiptToken();
    if (!token) return null;
    const data = JSON.stringify(Object.assign({}, body, { token }));
    if (data.length > 60000) return null;                     // ordine enorme: resta solo il messaggio
    const start = Date.now();
    let tries = 0, busy = false, done = false, timer = 0;
    const back = () => { if (!document.hidden) send(); };
    async function send() {
      if (busy || done) return;
      busy = true;
      clearTimeout(timer);
      try {
        const r = await fetch("/api/scontrino", {
          method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
          keepalive: true, body: data                           // arriva anche se il telefono passa subito a WhatsApp
        });
        done = r.ok || (r.status < 500 && r.status !== 429);    // 409: era già arrivato; gli altri rifiuti non cambiano riprovando
      } catch (e) { /* senza rete */ }
      busy = false;
      if (done || Date.now() - start > RECEIPT_GIVE_UP_MS) {
        done = true;
        window.removeEventListener("online", send);
        document.removeEventListener("visibilitychange", back);
      } else if (tries < RECEIPT_RETRY_MS.length) timer = setTimeout(send, RECEIPT_RETRY_MS[tries++]);
    }
    window.addEventListener("online", send);
    document.addEventListener("visibilitychange", back);
    send();
    return token;
  }
  const withReceiptLink = (msg, token) => token
    ? `${msg}\n\n🖨️ *Scontrino da stampare (per il locale):*\n${location.origin}/scontrino/${token}`
    : msg;

  let lastSent = null;                  // ultimo ordine aperto su WhatsApp e non ancora confermato dal cliente
  function submitOrder(e) {
    e.preventDefault();
    if (isLeaving($("cartDialog"))) return;
    const box = $("checkoutError");
    const errors = validateCheckout();
    showFieldErrors(errors);
    if (errors.length) {
      box.textContent = errors.length === 1 ? tr(errors[0].msg) : tr("Controlla questi punti:") + " " + errors.map(x => tr(x.msg)).join(" ");
      box.hidden = false;
      replayAnimation(box, "form-error");
      const first = errors.find(x => x.el);
      if (first && first.el) {
        first.el.focus({ preventScroll: true });
        first.el.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
      }
      return;
    }
    box.hidden = true;

    if (isOnline() && !CONFIG.demo) { startOnlinePayment(); return; }
    // Chi torna indietro e rimanda l'ordine tiene lo stesso codice: al locale si vede subito che è sempre quello
    const again = !!lastSent && Date.now() - lastSent.at < 30 * 60000;
    const code = again ? lastSent.code : orderCode();
    lastSent = { code, at: Date.now() };
    saveLastOrder();                     // per "Riordina": basta aprire WhatsApp, senza aspettare la conferma
    const pic = state.mode === "piccinino" ? { code, msg: piccininoMessage(code), savedAt: Date.now() } : null;
    if (pic) savePic(pic); else clearPic();
    openWhatsApp(withReceiptLink(buildMessage(code), sendReceipt(Object.assign(receiptBody(code), again ? { ancora: true } : {}))));
    closeDialog($("cartDialog"));
    setTimeout(() => pic ? showPicDialog(pic) : showSentDialog(code), DIALOG_OUT_MS + 40);
  }

  // Link con noopener: la pagina aperta non può controllare questa.
  // Indirizzo lungo api.whatsapp.com e non wa.me: il passaggio da wa.me rovina le emoji
  // (arrivano come "?"), soprattutto da computer.
  function openWhatsApp(text, number) {
    const url = `https://api.whatsapp.com/send?phone=${number || CONFIG.whatsappNumber}&text=${encodeURIComponent(text)}`;
    const a = h("a", { href: url, target: "_blank", rel: "noopener noreferrer", hidden: true });
    document.body.append(a);
    a.click();
    a.remove();
  }

  // ===================================================================
  //  PAGAMENTO ONLINE (Banca Sella / Axerve, tramite il server su Cloudflare)
  // ===================================================================
  const PAY_KEY = "blend-pagamento-v2";
  const PENDING_MAX_MS = 3 * 3600 * 1000;   // nome, indirizzo e allergie restano sul telefono al massimo 3 ore
  const PAY_PLACEHOLDER = "{{PAGAMENTO}}";
  const savePending = (p) => { try { localStorage.setItem(PAY_KEY, JSON.stringify(p)); } catch (e) { /* niente */ } };
  const clearPending = () => { try { localStorage.removeItem(PAY_KEY); } catch (e) { /* niente */ } };
  function loadPending() {
    try {
      const p = JSON.parse(localStorage.getItem(PAY_KEY) || "null");
      if (!p || typeof p.code !== "string" || typeof p.msg !== "string" || typeof p.total !== "number") return null;
      if (!(Date.now() - p.savedAt <= PENDING_MAX_MS)) { clearPending(); return null; }
      return p;
    } catch (e) { return null; }
  }

  // Dati scritti nel carrello: accompagnano il pagamento in sospeso, così chi torna dalla banca senza aver pagato li ritrova.
  // I consensi no: si danno di nuovo.
  const FORM_FIELDS = ["custName", "custTable", "custAddress", "custBell", "custTime", "custAllergies", "custNotes", "custEmail"];
  const formData = () => ({
    text: Object.fromEntries(FORM_FIELDS.map(id => [id, $(id).value])), zone: $("custZone").value,
    when: radioValue("when"), allergy: radioValue("allergy"), payment: radioValue("payment"), picks: [...allergyPicks]
  });
  function refillForm(f) {
    if (!f || typeof f !== "object" || !f.text) return;
    FORM_FIELDS.forEach(id => { if (typeof f.text[id] === "string" && !$(id).value) $(id).value = f.text[id]; });
    if (CONFIG.deliveryZones.includes(f.zone)) $("custZone").value = f.zone;
    ["when", "allergy", "payment"].forEach(name => document.querySelectorAll(`input[name="${name}"]`).forEach(r => { if (r.value === f[name]) r.checked = true; }));
    (Array.isArray(f.picks) ? f.picks : []).filter(a => EU_ALLERGENS.includes(a)).forEach(a => allergyPicks.add(a));
    document.querySelectorAll("#allergyPicks [data-allergen]").forEach(b => b.setAttribute("aria-pressed", String(allergyPicks.has(b.dataset.allergen))));
    updateTimeUI();
    updateAllergyUI();
    updatePaymentUI();
  }

  function setPayBusy(busy, text) {
    const btn = $("submitBtn");
    btn.disabled = busy;
    btn.classList.toggle("is-busy", busy);
    if (busy) btn.textContent = tr(text); else updateSubmitLabel();
  }

  async function startOnlinePayment() {
    const box = $("checkoutError");
    const expected = getTotals().total;
    setPayBusy(true, "Apro il pagamento sicuro…");
    try {
      const res = await fetch(API.crea, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          mode: state.mode,
          name: clean($("custName").value, 50),
          email: $("custEmail").value.trim().slice(0, 50),
          lang: LANG,                      // lingua della pagina della banca
          cart: cartForServer()
        })
      }).catch(() => { throw new Error("Non c'è connessione: controlla la rete e riprova."); });
      if (res.status === 429) throw new Error("Troppi tentativi in poco tempo: aspetta un minuto e riprova.");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Il pagamento online non è disponibile in questo momento. Scegli un altro metodo.");
      // Controlli sulla risposta: si va solo sulla pagina di Banca Sella, con un codice generato dal server
      if (!BANK_PAGE.test(String(data.url || "")) || !SERVER_CODE.test(String(data.orderCode || "")) || typeof data.receipt !== "string") {
        throw new Error("Risposta del pagamento non valida: riprova o scegli un altro metodo.");
      }
      if (Math.abs(data.total - expected) > 0.005) {
        throw new Error(tr("I prezzi sono stati aggiornati (totale corretto {x}): ricarica la pagina e rifai l'ordine.", { x: eur(data.total) }));
      }
      savePending({
        code: data.orderCode, receipt: data.receipt, total: data.total,
        msg: buildMessage(data.orderCode, PAY_PLACEHOLDER), print: receiptBody(data.orderCode), form: formData(), savedAt: Date.now(), paid: false
      });
      saveState();
      location.href = data.url;          // pagina di pagamento di Banca Sella
    } catch (err) {
      setPayBusy(false);
      box.textContent = tr(err.message || "Il pagamento online non è riuscito. Riprova o scegli un altro metodo.");
      box.hidden = false;
      replayAnimation(box, "form-error");
    }
  }

  // Al ritorno dalla pagina della banca: verifica e ultimo passo su WhatsApp.
  // Anche chi ha pagato e ha chiuso la pagina della banca senza tornare: alla riapertura del sito si ricontrolla da soli.
  async function handlePaymentReturn() {
    // La banca potrebbe aggiungere parametri suoi: il codice si cerca nell'indirizzo, non si dà per scontata la forma
    const href = location.href;
    const paidMatch = /[?&]pagato=(BL\d{4}-\d{4}-[A-Z2-9]{6})(?![A-Z0-9])/.exec(href);
    const cancelled = /[?&]annullato=/.test(href);
    if (paidMatch || cancelled || location.search) history.replaceState(null, "", location.pathname + location.hash);

    const pending = loadPending();
    if (!pending) return;
    if (pending.paid) { showPaidDialog(pending); return; }   // pagato ma messaggio non ancora inviato
    const back = cancelled || (!!paidMatch && paidMatch[1] === pending.code);      // arriva adesso dalla banca
    // Non pagato: si riapre il carrello con i dati già scritti e il motivo bene in vista
    const retry = (text) => {
      if (!state.cart.length) { showToast(text); return; }
      refillForm(pending.form);
      openCart();
      $("checkoutError").textContent = tr(text);
      $("checkoutError").hidden = false;
      $("checkoutError").scrollIntoView({ block: "center" });
    };
    if (cancelled) { afterSplash(() => retry("Pagamento annullato: puoi riprovare o scegliere un altro metodo.")); return; }

    if (back) showToast("Verifico il pagamento con la banca…");
    try {
      const cents = Math.round(pending.total * 100);
      const res = await fetch(`${API.verifica}?ordine=${encodeURIComponent(pending.code)}&importo=${cents}&r=${encodeURIComponent(pending.receipt || "")}`, { credentials: "same-origin" });
      if (!res.ok) throw new Error("verifica non riuscita: " + res.status);
      const d = await res.json();
      if (d.paid === true) {
        pending.paid = true;
        pending.amount = d.amount;
        pending.msg = pending.msg.replace(PAY_PLACEHOLDER,
          `✅ PAGATO ONLINE ${eur(d.amount)} con Banca Sella${d.test ? " (PROVA, non valido)" : ""} – da verificare nel pannello della banca col codice ordine`);
        savePending(pending);
        afterSplash(() => showPaidDialog(pending));
      } else if (!back) { /* niente pagamento da segnalare */ }
      else if (d.pending) afterSplash(() => showToast("Il pagamento è ancora in verifica: riprova tra qualche minuto ricaricando la pagina"));
      else afterSplash(() => retry("Il pagamento non risulta completato. Puoi riprovare o scegliere un altro metodo."));
    } catch (e) {
      if (back) afterSplash(() => showToast("Non riesco a verificare il pagamento ora: ricarica la pagina tra poco"));
    }
  }

  function showPaidDialog(p) {
    $("paidAmount").textContent = eur(p.amount || p.total);
    $("paidCode").textContent = p.code;
    openDialog($("paidDialog"));
  }

  function setupPaidDialog() {
    $("paidSend").addEventListener("click", () => {
      if (isLeaving($("paidDialog"))) return;
      const p = loadPending();
      if (!p) { closeDialog($("paidDialog")); return; }
      saveLastOrder();
      const print = p.print && typeof p.print === "object" ? Object.assign({}, p.print, { payment: { method: ONLINE } }) : null;
      openWhatsApp(withReceiptLink(p.msg, print ? sendReceipt(print) : null));
      closeDialog($("paidDialog"));
      setTimeout(() => showSentDialog(p.code), DIALOG_OUT_MS + 40);
    });
  }

  function resetCheckoutForm() {
    $("checkoutForm").reset();
    cashPick = null;
    allergyPicks.clear();
    document.querySelectorAll("#allergyPicks [aria-pressed]").forEach(b => b.setAttribute("aria-pressed", "false"));
    updateTimeUI();
    updateAllergyUI();
    updatePaymentUI();
    $("checkoutError").hidden = true;
    document.querySelectorAll("#checkoutForm [aria-invalid]").forEach(el => markInvalid(el, false));
    fieldErrors().forEach(dropError);
  }

  function setupCheckout() {
    $("checkoutForm").addEventListener("submit", submitOrder);
    $("custCash").addEventListener("input", renderCash);
    document.querySelectorAll('input[name="when"]').forEach(r => r.addEventListener("change", () => {
      updateTimeUI();
      if (r.value === "time" && r.checked) $("custTime").focus();
    }));
    document.querySelectorAll('input[name="allergy"]').forEach(r => r.addEventListener("change", () => {
      $("allergyBlock").querySelectorAll("input[type=radio]").forEach(x => markInvalid(x, false));
      updateAllergyUI();
      if (r.value === "yes" && r.checked) $("custAllergies").focus();
    }));
    // Appena il cliente corregge un campo, tolgo il segnale d'errore
    $("checkoutForm").addEventListener("input", e => markInvalid(e.target, false));
    $("checkoutForm").addEventListener("change", e => markInvalid(e.target, false));

    $("sentYes").addEventListener("click", () => {
      saveLastOrder();
      lastSent = null;
      clearPending();
      state.cart = [];
      clearSaved();
      renderCart();
      resetCheckoutForm();
      closeDialog($("sentDialog"));
      showToast("Grazie! Attendi la conferma del locale su WhatsApp 💚");
    });
    $("sentNo").addEventListener("click", () => {
      closeDialog($("sentDialog"));
      const p = loadPending();
      // se l'ordine è già pagato si torna al passo "invia su WhatsApp", non al carrello
      setTimeout(() => (p && p.paid ? showPaidDialog(p) : openCart()), DIALOG_OUT_MS + 40);
    });
  }



  // ===================================================================
  //  ESAURITI (li segna il locale dalla pagina gestione.html)
  // ===================================================================
  const soldOut = new Set();
  let soldOutAt = 0;                     // ultima lettura riuscita
  const menuKey = (secId, name, option) => `m|${secId}|${name}` + (option ? `|${option}` : "");
  const optSoldOut = (secId, item, opt) => soldOut.has(menuKey(secId, item.name, opt ? opt.name : ""));
  const itemAllSoldOut = (sec, item) => item.options ? item.options.every(o => optSoldOut(sec.id, item, o)) : optSoldOut(sec.id, item, null);
  const ingSoldOut = (group, i) => soldOut.has(`p|${group}|${i}`);
  const additionSoldOut = (i) => ingSoldOut(ADDITION_GROUP.get(i), i);      // ingrediente delle poké aggiunto a un piatto
  const extraSoldOut = (g, name) => name !== g.values[0].name && soldOut.has(`x|${g.label}|${name}`);
  function isSoldOut(it) {
    if (it.type === "menu") {
      if (soldOut.has(menuKey(it.sec, it.name, it.option)) || (it.added || []).some(additionSoldOut)) return true;
      const item = findMenuItem(it.sec, it.name);
      const spec = item ? extrasSpec(item, optionOf(item, it.option)) : null;
      return !!(spec && Array.isArray(it.extras) && it.extras.some((n, i) => spec[i] && extraSoldOut(spec[i], n)));
    }
    if (it.type === "poke") return POKE_DATA.some(g => (it.selected[g.key] || []).some(i => ingSoldOut(g.key, i)));
    return false;
  }

  async function loadSoldOut() {
    if (CONFIG.demo || location.protocol === "file:") return;
    try {
      const res = await fetch("/api/esauriti", { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) return;
      const d = await res.json();
      if (!d || !Array.isArray(d.ids)) return;
      const ids = d.ids.filter(x => typeof x === "string" && x.length < 200).slice(0, 500);
      soldOutAt = Date.now();
      if (ids.length === soldOut.size && ids.every(x => soldOut.has(x))) return;      // niente di nuovo: non si tocca la pagina
      soldOut.clear();
      ids.forEach(x => soldOut.add(x));
      applySoldOut();
    } catch (e) { /* senza rete o senza server: tutto resta disponibile */ }
  }
  const refreshSoldOut = (olderThanMs) => { if (Date.now() - soldOutAt > olderThanMs) loadSoldOut(); };

  // La pagina può restare aperta a lungo: si ricontrolla quando il cliente ci torna e, se ha qualcosa nel carrello, ogni minuto
  function setupRefresh() {
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { syncCart(); updateOpenStatus(); refreshSoldOut(30000); } });
    setInterval(() => {
      if (document.hidden) return;
      updateOpenStatus();
      if (state.cart.length) refreshSoldOut(55000);
    }, 60000);
  }

  // Il locale ha fermato (o riacceso) gli ordini dal Piccinino
  function applyModes() {
    if ($("builderModes").childElementCount === availableModes().length) return;
    renderModes();
    if (availableModes().includes(state.mode)) return;
    setMode("asporto");
    showToast("Ora non portiamo ordini al Piccinino: scegli un'altra modalità");
  }

  function applySoldOut() {
    applyModes();
    MENU_SECTIONS.forEach(sec => sec.items.forEach(item => {
      const card = cards.get(sec.id + "|" + item.name);
      const all = itemAllSoldOut(sec, item);
      card.classList.toggle("is-soldout", all);
      card.querySelectorAll(".add-btn, .edit-btn").forEach(b => { b.disabled = all; });
      const badge = card.querySelector(".soldout-badge");
      if (all && !badge) card.querySelector(".dish-top").append(h("span", { class: "soldout-badge", text: "Esaurito" }));
      if (!all && badge) badge.remove();
      card.querySelectorAll(".mini-chip[data-opt]").forEach(c => c.classList.toggle("is-soldout", soldOut.has(menuKey(sec.id, item.name, c.dataset.opt))));
    }));
    let removed = false;
    POKE_DATA.forEach(g => {
      const keep = state.poke.selected[g.key].filter(i => !ingSoldOut(g.key, i));
      if (keep.length !== state.poke.selected[g.key].length) removed = true;
      state.poke.selected[g.key] = keep;
    });
    document.querySelectorAll("#ingredientsContainer .ing-chip[data-group]").forEach(chip => {
      const off = ingSoldOut(chip.dataset.group, chip.dataset.item);
      chip.classList.toggle("is-soldout", off);
      chip.disabled = off;
    });
    updateSteps();
    updateIngredientsUI();
    updatePokePrice();
    renderCart();
    if (removed) showToast("Alcuni ingredienti sono finiti e li abbiamo tolti dalla tua poké");
  }

  // ===================================================================
  //  RIORDINA L'ULTIMO ORDINE (solo i prodotti, mai i dati personali)
  // ===================================================================
  const LAST_KEY = "blend-ultimo-ordine-v1";
  const LAST_MAX_DAYS = 90;

  function saveLastOrder() {
    try {
      const items = state.cart.map(it => it.type === "poke"
        ? { type: "poke", size: it.size, cutlery: it.cutlery, selected: it.selected, qty: it.qty }
        : { type: "menu", sec: it.sec, name: it.name, option: it.option, choice: it.choice, removed: it.removed, added: it.added, extras: it.extras || [], qty: it.qty });
      if (items.length) { localStorage.setItem(LAST_KEY, JSON.stringify({ savedAt: Date.now(), items })); lastItems = undefined; }
    } catch (e) { /* memoria piena o non disponibile: pazienza */ }
  }

  function loadLastOrder() {
    try {
      const d = JSON.parse(localStorage.getItem(LAST_KEY) || "null");
      if (!d || !Array.isArray(d.items) || !(Date.now() - d.savedAt <= LAST_MAX_DAYS * 86400000)) { localStorage.removeItem(LAST_KEY); return null; }
      const items = d.items.slice(0, 60).map(normalizeCartItem).filter(Boolean);
      return items.length ? items : null;
    } catch (e) { return null; }
  }

  let lastItems, reorderShown = "";          // letto dalla memoria una volta sola (undefined = da leggere)
  const cartSig = (list) => list.map(it => (it.type === "poke"
    ? "p|" + it.size + "|" + it.cutlery + "|" + JSON.stringify(it.selected) : it.id) + "×" + it.qty).sort().join("§");

  function renderReorder() {
    if (lastItems === undefined) lastItems = loadLastOrder();
    const box = $("reorderBox"), items = lastItems, sig = items ? cartSig(items) : "";
    // niente "Riordina" se il carrello contiene già proprio quell'ordine (evita di raddoppiarlo)
    box.hidden = !items || (state.cart.length > 0 && cartSig(state.cart) === sig);
    if (box.hidden || reorderShown === sig) return;
    reorderShown = sig;
    const names = items.map(it => (it.qty > 1 ? it.qty + "× " : "") + itemTitle(it, true));
    const total = round2(items.reduce((s, it) => s + unitPrice(it) * it.qty, 0));
    box.replaceChildren(h("div", { class: "reorder-card" },
      h("div", { class: "reorder-text" },
        h("p", { class: "reorder-title", text: "🔁 Il tuo ultimo ordine" }),
        h("p", { class: "reorder-list", text: names.slice(0, 3).join(" · ") + (names.length > 3 ? " " + tr("e altri {n}", { n: names.length - 3 }) : "") }),
        h("p", { class: "reorder-total", text: tr("Oggi {x}", { x: eur(total) }) })),
      h("div", { class: "reorder-actions" },
        h("button", { type: "button", class: "btn-primary reorder-btn", onclick: (e) => reorder(e.currentTarget) }, "Riordina"),
        h("button", { type: "button", class: "reorder-forget", "aria-label": "Dimentica l'ultimo ordine",
          onclick: () => { try { localStorage.removeItem(LAST_KEY); } catch (err) { /* niente */ } lastItems = null; renderReorder(); } }, "✕"))
    ));
  }

  function reorder(btn) {
    const items = lastItems;
    if (!items) return;
    const spot = btn.getBoundingClientRect();          // il riquadro sparisce appena i prodotti sono nel carrello
    let added = 0, skipped = 0;
    for (const it of items) {
      if (isSoldOut(it)) { skipped++; continue; }
      if (getTotals().qty + it.qty > MAX_TOTAL_QTY) { skipped++; continue; }
      const same = it.type === "menu" ? state.cart.find(c => c.id === it.id) : null;
      if (same) same.qty = Math.min(MAX_QTY, same.qty + it.qty);
      else state.cart.push(Object.assign({}, it, it.type === "poke" ? { id: "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) } : {}));
      added++;
    }
    if (!added) { showToast("I prodotti del tuo ultimo ordine oggi non sono disponibili"); return; }
    renderCart();
    saveState();
    flyToCart({ isConnected: true, getBoundingClientRect: () => spot }, "🔁");
    showToast(skipped ? tr("Aggiunti {n} prodotti ({m} non disponibili oggi)", { n: added, m: skipped }) : "Il tuo ultimo ordine è nel carrello ✓");
  }

  // ===================================================================
  //  INFORMATIVA PRIVACY
  // ===================================================================
  function renderPrivacy() {
    const b = CONFIG.business;
    const fill = (v) => v ? document.createTextNode(v) : h("span", { class: "todo", text: "[da completare]" });
    $("privacyText").replaceChildren(
      h("h4", { text: "Chi tratta i dati" }),
      h("p", null, tr("Titolare del trattamento:") + " ", fill(b.company || ""), ", ", fill(b.address), ". " + tr("Contatti:") + " ", fill(b.email), "."),
      h("h4", { text: "Quali dati e perché" }),
      h("ul", null,
        h("li", null, "Nome, modalità (ritiro, tavolo o consegna), indirizzo, orario e note: servono per preparare e consegnare l'ordine (esecuzione del contratto)."),
        h("li", null, "Allergie e intolleranze: sono dati sulla salute. Li usiamo solo con il tuo consenso esplicito e solo per preparare l'ordine in sicurezza."),
        h("li", null, "Numero di telefono: lo riceviamo da WhatsApp quando invii il messaggio, per risponderti sull'ordine."),
        PICCININO_READY ? h("li", null, "Se scegli \"Sono al Piccinino\", nome, tavolo, prodotti e totale li invii tu anche al Piccinino su WhatsApp, per ricevere l'ordine al tavolo e pagare lì. Allergie e note arrivano solo al Blend.") : null,
        h("li", null, "Indirizzo IP: come in ogni sito, il server lo vede quando si apre una pagina. Serve a farla arrivare e a fermare gli abusi (legittimo interesse): non lo conserviamo e non lo colleghiamo agli ordini."),
        CONFIG.onlinePayment.enabled ? h("li", null, "Pagamento online: nome ed email vengono inviati a Banca Sella (Axerve) per gestire il pagamento e la ricevuta. I dati della carta li tratta solo la banca: noi non li vediamo e non li conserviamo.") : null
      ),
      h("h4", { text: "Come avviene l'invio" }),
      h("p", null, "Il sito compone un messaggio che invii tu su WhatsApp (servizio di Meta). Per la stampa in cucina, una copia dell'ordine (lo scontrino, con nome, modalità, indirizzo, allergie e note) resta sul server del sito (Cloudflare) per al massimo 48 ore: si apre solo con il link segreto in fondo al messaggio e poi si cancella da sola."),
      h("p", null, tr("Il carrello resta solo sul tuo telefono per al massimo {h} ore; con il pagamento online, i dati dell'ordine in attesa al massimo 3 ore. Dopo l'invio, per il tasto \"Riordina\" il telefono ricorda solo i prodotti dell'ultimo ordine (mai nome, indirizzo o allergie) per al massimo {g} giorni: puoi cancellarli con la ✕. Se cambi lingua, il telefono ricorda anche quella scelta.",
        { h: CONFIG.cartMaxAgeHours, g: LAST_MAX_DAYS }) + (PICCININO_READY ? " " + tr("Con \"Sono al Piccinino\", finché non mandi anche il secondo messaggio il suo testo (nome, tavolo, prodotti) resta sul telefono, al massimo per 30 minuti.") : "")),
      h("p", null, "Meta e Cloudflare possono trattare i dati anche fuori dall'Unione Europea (per esempio negli Stati Uniti), con le garanzie previste dal GDPR, come le clausole contrattuali tipo della Commissione europea."),
      h("h4", { text: "Per quanto tempo" }),
      h("p", null, "Sul server del sito lo scontrino resta al massimo 48 ore e i registri tecnici (solo errori e orario) al massimo 3 giorni. Le chat WhatsApp degli ordini si cancellano automaticamente dopo 90 giorni, grazie ai messaggi temporanei attivi sul nostro numero."),
      h("p", null, "Per statistiche interne contiamo, in forma anonima, gli ordini con importo e modalità, i prodotti, le scelte (es. ingredienti), il giorno e la fascia oraria: senza nome, telefono, indirizzo, note o allergie. Da questi numeri non si può risalire a nessuno, quindi non sono dati personali e restano senza scadenza."),
      h("h4", { text: "I tuoi diritti" }),
      h("p", null, tr("Puoi chiedere accesso, rettifica o cancellazione dei dati e revocare il consenso scrivendo a") + " ", fill(b.email), ". " + tr("Puoi anche presentare reclamo al Garante per la protezione dei dati personali (garanteprivacy.it).")),
      LANG === "it" ? "" : h("p", null, tr("Traduzione di cortesia: in caso di dubbio vale il testo italiano."))
    );
  }


  // ===================================================================
  //  DOVE SIAMO E CONTATTI
  // ===================================================================
  function renderContacts() {
    const b = CONFIG.business;
    const place = b.address ? b.name + ", " + b.address : b.name;
    const ig = /^[A-Za-z0-9._]{1,30}$/.test(b.instagram || "") ? b.instagram : "";
    const ext = { target: "_blank", rel: "noopener noreferrer" };
    $("contactInfo").replaceChildren(...[
      b.address ? h("p", { class: "contact-address", text: b.address }) : null,
      h("div", { class: "contact-actions" },
        h("a", Object.assign({ class: "contact-btn", href: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(place) }, ext), "🗺️ Come arrivare"),
        h("a", Object.assign({ class: "contact-btn", href: "https://wa.me/" + CONFIG.whatsappNumber }, ext), "💬 Scrivici su WhatsApp"),
        b.phone ? h("a", { class: "contact-btn", href: "tel:" + b.phone.replace(/[^\d+]/g, "") }, "📞 Chiama") : null,
        ig ? h("a", Object.assign({ class: "contact-btn", href: "https://www.instagram.com/" + ig + "/" }, ext), "📸 Instagram") : null
      )
    ].filter(Boolean));
  }

  // ===================================================================
  //  PIÈ DI PAGINA
  // ===================================================================
  function renderFooter() {
    const b = CONFIG.business;
    const lines = [];
    lines.push(h("div", { class: "footer-brand" },
      h("p", { class: "footer-logo", text: "BLEND" }),
      h("p", { class: "footer-thanks", text: "Grazie per averci scelto 💚" })));
    lines.push(h("p", null, h("strong", { text: b.company || b.name })));
    if (b.address) lines.push(h("p", { text: b.address }));
    if (b.vat) lines.push(h("p", { text: tr("P.IVA") + " " + b.vat }));
    if (b.email) lines.push(h("p", null, h("a", { href: "mailto:" + b.email }, b.email)));
    if (b.phone) lines.push(h("p", null, tr("Tel.") + " ", h("a", { href: "tel:" + b.phone.replace(/[^\d+]/g, ""), text: b.phone })));
    if (CONFIG.hours.enabled) {
      const days = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];
      const order = [1, 2, 3, 4, 5, 6, 0];
      lines.push(h("div", { class: "footer-hours" },
        h("p", null, h("strong", { text: "Orari" })),
        order.map(d => {
          const s = CONFIG.hours.week[d] || [];
          return h("p", { text: tr(days[d]) + ": " + (s.length ? s.map(([a, c]) => a + "–" + c).join(", ") : tr("chiuso")) });
        })
      ));
    }
    lines.push(h("div", { class: "footer-links" },
      h("button", { type: "button", "data-open-privacy": true, text: "Informativa privacy" }),
      h("a", { href: "#sec-allergeni", text: "Allergeni" })
    ));
    lines.push(h("p", { class: "footer-version", text: tr("Versione {v}", { v: APP_VERSION }) }));
    $("siteFooter").replaceChildren(...lines);

    const missing = ["company", "address", "vat"].filter(k => !b[k]);
    if (missing.length) console.warn("BLEND: mancano dati obbligatori dell'attività in CONFIG.business:", missing.join(", "));
  }

  // ===================================================================
  //  SCHERMATA DI BENVENUTO
  // ===================================================================
  // Avvisi e finestre dell'avvio aspettano che la schermata di benvenuto sia finita
  const afterSplash = (fn) => {
    if ($("splash")) document.addEventListener("blend:splash-finita", () => setTimeout(fn, 250), { once: true });
    else fn();
  };
  function setupSplash() {
    // L'anello e l'uscita li gestisce il piccolo script dentro index.html, che segue il caricamento vero.
    const splash = $("splash");
    if (splash && document.documentElement.classList.contains("no-splash")) splash.remove();
  }

  // ===================================================================
  //  INSTALLAZIONE APP
  // ===================================================================
  let deferredPrompt = null;      // l'invito del browser può arrivare prima che la lingua sia pronta: si ascolta da subito
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferredPrompt = e; });
  function setupInstall() {
    const btn = $("installAppBtn");
    const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    if (standalone) btn.hidden = true;

    // Dal browser interno di Instagram, Facebook… non si può installare niente: prima si passa a quello del telefono
    $("installInApp").hidden = !/Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|Snapchat/i.test(navigator.userAgent);

    window.addEventListener("appinstalled", () => { btn.hidden = true; showToast("App installata 🎉"); });

    btn.addEventListener("click", () => {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        deferredPrompt.userChoice.finally(() => { deferredPrompt = null; });
      } else {
        openDialog($("installDialog"));
      }
    });

    if ("serviceWorker" in navigator) {
      const register = () => {
        // Con Trusted Types attivi il browser accetta solo indirizzi approvati da questa regola
        let swUrl = "sw.js";
        try {
          if (window.trustedTypes && window.trustedTypes.createPolicy) {
            const policy = window.trustedTypes.createPolicy("blend", {
              createScriptURL: (u) => { if (u === "sw.js") return u; throw new TypeError("Indirizzo non consentito"); }
            });
            swUrl = policy.createScriptURL("sw.js");
          }
        } catch (e) { /* regola già creata o non disponibile */ }
        navigator.serviceWorker.register(swUrl).catch(err => console.warn("Service worker non registrato:", err));
      };
      if (document.readyState === "complete") register(); else window.addEventListener("load", register, { once: true });
    }
  }

  function setupLogo() {
    const img = $("logoImg");
    const fallback = () => { img.hidden = true; $("logoStrip").hidden = true; $("logoFallback").hidden = false; };
    if (img.complete && img.naturalWidth === 0) fallback();
    else img.addEventListener("error", fallback, { once: true });
  }

  // ===================================================================
  //  AVVIO
  // ===================================================================
  function init() {
    translatePage();
    setupSplash();
    loadState();
    setupLanguage();
    setupAllergyPicks();
    setupLogo();
    setupInstall();
    setupDialogs();
    setupZones();
    renderPayments();
    setupCheckout();
    setupPaidDialog();
    setupPicDialog();

    renderModes();
    renderSizes();
    renderIngredients();
    renderMenu();
    renderAllergenInfo();
    renderContacts();
    setupStickyBowl();
    loadSoldOut();
    renderNav();
    renderFooter();

    document.querySelectorAll("[data-cutlery]").forEach(b => b.addEventListener("click", () => setCutlery(b.dataset.cutlery)));
    $("addPokeBtn").addEventListener("click", addCustomPoke);
    $("prodConfirm").addEventListener("click", confirmProduct);
    $("prodMinus").addEventListener("click", () => { prod.qty = Math.max(1, prod.qty - 1); updateProductFooter(); });
    $("prodPlus").addEventListener("click", () => { prod.qty = Math.min(MAX_QTY, prod.qty + 1); updateProductFooter(); });
    $("cartBar").addEventListener("click", openCart);

    setMode(state.mode);
    updateTimeUI();
    updateAllergyUI();
    updateOpenStatus();
    setupRefresh();
    setupReveal();
    const fromBank = /[?&](pagato|annullato)=/.test(location.search);
    handlePaymentReturn();
    // Tornando indietro dalla pagina della banca il browser può riaprire la pagina com'era, con il tasto ancora fermo
    window.addEventListener("pageshow", e => { if (e.persisted) { setPayBusy(false); syncCart(); handlePaymentReturn(); } });
    const pic = loadPic();                   // secondo messaggio rimasto in sospeso
    if (pic) afterSplash(() => showPicDialog(pic));
    const top = $("stickyTop");
    let ticking = false, scrolled = null;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const now = window.scrollY > 8;
        if (now !== scrolled) { scrolled = now; top.classList.toggle("scrolled", now); }
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    if (state.cart.length && !fromBank && !loadPending()) afterSplash(() => showToast("Abbiamo ritrovato il tuo carrello 🛒"));
    // Menu pronto: l'anello della schermata di benvenuto può arrivare al 100%
    requestAnimationFrame(() => { if (typeof window.blendSplashReady === "function") window.blendSplashReady(); });
  }

  // In italiano si parte subito. In un'altra lingua si aspettano i suoi testi (già in arrivo da index.html, il più
  // delle volte dalla copia salvata) per al massimo 5 secondi: se non arrivano, il sito si apre in italiano.
  const lingua = window.blendLingua;
  // Se l'avvio si interrompe, index.html ripara la copia salvata o mostra come ordinare su WhatsApp
  const start = () => {
    try { init(); window.blendPronto = true; $("guasto").hidden = true; }      // rete lentissima: se l'avviso era già uscito, si toglie
    catch (e) { console.error("Avvio non riuscito:", e); if (window.blendGuasto) window.blendGuasto(); }
  };
  if (!lingua || lingua.code === "it" || !hasOwn(LINGUE, lingua.code) || !lingua.testi) start();
  else Promise.race([lingua.testi, new Promise(done => setTimeout(done, 5000, null))]).catch(() => null).then(d => {
    if (d && typeof d === "object" && !Array.isArray(d)) {
      DICT = Object.fromEntries(Object.entries(d).filter(([, v]) => typeof v === "string"));
      LANG = lingua.code;
    }
    document.documentElement.lang = LANG;
    start();
  });
})();
