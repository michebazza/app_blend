// FILE GENERATO AUTOMATICAMENTE da app.js: non modificarlo a mano.
// Se cambiano i prezzi nel sito, va rigenerato (vedi LEGGIMI-PAGAMENTI.md).
export const FEES = {
  deliveryFee: 2.50,
  eatInFeePerPoke: 1.00,
  deliveryMinOrder: 0,
  deliveryZones: [],
  premiumCountsInLimit: true,
  piccininoFee: 2.00,
  piccininoActive: false
};

export const POKE_SIZES = {
    Piccolo: { price: 10, base: 1, protein: 1, veggy: 3, salsa: 1, topping: 1 },
    Medio:   { price: 12, base: 1, protein: 2, veggy: 4, salsa: 2, topping: 2 },
    Grande:  { price: 14, base: 1, protein: 3, veggy: 4, salsa: 2, topping: 3 }
  };

export const POKE_DATA = [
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

export const MENU_SECTIONS = [
    { id: "poke-proposte", title: "🥣 Poké & Proposte", customAdd: true, removable: true, items: [
      { name: "Manushi", price: 13.00, img: "manushi.jpg", desc: "Riso sushi, pomodorini, zucchine marinate, avocado, mango, Philadelphia, salmone crudo, salsa teriyaki, salsa di soia, granella di pistacchio, granella di mandorle." },
      { name: "Venerade", price: 13.00, img: "venerade.jpg", desc: "Riso Venere, alghe, olive taggiasche, edamame, cipolla caramellata, tonno crudo, feta, proteina del giorno, salsa yogurt, maio-citronette, semi di sesamo, semi di zucca." },
      { name: "Elicous", price: 12.00, img: "elicous.jpg", desc: "Cous cous, pomodorini, ceci, melanzane, carote, pollo, uovo, salsa agrodolce piccante, maio-vinaigrette, semi di girasole." },
      { name: "Insaladario", price: 12.00, img: "insaladario.jpg", desc: "Insalata, pomodorini, mais, carote, cipolla, uovo, filetto di tonno sott'olio, maio-vegana, salsa yogurt, cipolla croccante, semi di sesamo." },
      { name: "Vellutata di patate e porri", price: 13.00, img: "vellutata-patate-porri.jpg", desc: "Vellutata di patate e porri con Philadelphia e bacon.",
        ing: ["Vellutata di patate e porri", "Philadelphia", "Bacon"] }
    ]},
    { id: "burgers-toast", title: "🍔 Burgers & Toast", removable: true, items: [
      { name: "Salmon Lebon", price: 12.00, img: "salmon-lebon.jpg", desc: "Pomodorini, zucchine marinate, avocado, salmone crudo, maio-piccante, teriyaki, semi di sesamo." },
      { name: "Ton Cruise", price: 12.00, img: "ton-cruise.jpg", desc: "Pomodorini, cipolle caramellate, avocado, tonno crudo, maio-citronette, salsa yogurt, semi di zucca." },
      { name: "Veg Pitt", price: 12.00, img: "veg-pitt.jpg", desc: "Burrata, pomodori secchi, insalatina, uova sode, maio vegana, pistacchio." },
      { name: "Chick Norris", price: 12.00, img: "chick-norris.jpg", desc: "Insalata, pollo c.b.t., bacon croccante, maionese al pepe, mandorle tostate." },
      { name: "Tostone del Re Leone", price: 7.00, img: "tostone-del-re-leone.jpg", desc: "Toast con prosciutto cotto, fontina, uovo, patate lesse, maionese.",
        ing: ["Prosciutto cotto", "Fontina", "Uovo", "Patate lesse", "Maionese"] }
    ]},
    { id: "brunch", title: "🥑 Brunch", removable: true, items: [
      { name: "Club Sandwich", price: 12.00, img: "club-sandwich.jpg", desc: "Pollo c.b.t. con maio-citronette, pomodoro a fette, insalata iceberg, bacon croccante.",
        ing: ["Pollo c.b.t.", "Maio-citronette", "Pomodoro a fette", "Insalata iceberg", "Bacon croccante"] },
      { name: "Avocado Toast", price: 12.00, img: "avocado-toast.jpg", desc: "Salmone affumicato, Philadelphia, pomodorini, crema di avocado, maio-citronette." },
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
          { label: "Sciroppo", values: [{ name: "Nessuno", add: 0 }, { name: "Panettone", add: 0.60 }, { name: "Cioccolato bianco", add: 0.60 }, { name: "Burro di arachidi", add: 0.60 }, { name: "Vaniglia", add: 0.60 }, { name: "Cookie al cioccolato", add: 0.60 }, { name: "Pumpkin spice", add: 0.60 }, { name: "Acero", add: 0.60 }, { name: "Cannella", add: 0.60 }, { name: "Caramello", add: 0.60 }, { name: "Caramello salato", add: 0.60 }, { name: "Macaron", add: 0.60 }, { name: "Nocciola", add: 0.60 }] }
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
        { name: "Kübacher Red 33cl", price: 5.00, desc: "Birra rossa doppelbock." },
        { name: "Kübacher Weizen Hell 50cl", price: 6.00, desc: "Weizen speziata e fruttata." }
      ]},
      { name: "Birre artigianali", desc: "Del territorio.", alcol: true, options: [
        { name: "Wombat", price: 6.00, desc: "India Pale Ale (5,5% vol), note di pompelmo rosa." },
        { name: "Sunnytrail", price: 6.00, desc: "Session Pale Ale (4,0% vol), agrumi e frutti tropicali." },
        { name: "Gorgona", price: 6.00, desc: "Chiara Strong Ale (7,0% vol), fruttata e fine erbaceo." }
      ]}
    ]}
  ];
