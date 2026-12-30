// Gestione degli esauriti. Il PIN non viene mai salvato: resta in memoria solo finché la pagina è aperta.
// Con "Ricorda questo tablet" il server dà un pass firmato (valido un anno, scade se il PIN cambia)
// che resta sul tablet al posto del PIN. Niente innerHTML: il testo resta sempre testo.
(function () {
  "use strict";
  // Vecchio indirizzo → nuovo indirizzo ufficiale (sul tablet va reinserito il PIN una volta)
  if (location.hostname === "app-blend.michebazza.workers.dev") {
    location.replace("https://blend.nologohub.com" + location.pathname + location.search + location.hash);
    return;
  }
  // Pagina salvata prima della 1.16.2 con questo codice più nuovo: si riscarica tutto e si riapre (un tentativo al minuto)
  if (!document.documentElement.dataset.v) {
    let again = false;
    try { again = Date.now() - (Number(sessionStorage.getItem("blend-riparazione")) || 0) > 60000; sessionStorage.setItem("blend-riparazione", String(Date.now())); } catch (e) { /* niente */ }
    if (again) {
      (async () => {
        try { for (const k of await caches.keys()) await caches.delete(k); } catch (e) { /* niente */ }
        await Promise.all(["gestione.html", "gestione"].map(u => fetch(u, { cache: "reload" }).catch(() => null)));
        location.reload();
      })();
      return;
    }
  }
  const $ = (id) => document.getElementById(id);
  let pin = "";
  const PASS_KEY = "blend-gestione-tablet-v1";
  const loadPass = () => { try { return localStorage.getItem(PASS_KEY) || ""; } catch (e) { return ""; } };
  const savePass = (p) => { try { localStorage.setItem(PASS_KEY, p); } catch (e) { /* niente */ } };
  const clearPass = () => { try { localStorage.removeItem(PASS_KEY); } catch (e) { /* niente */ } };
  let pass = loadPass();
  let catalog = [];
  let switches = [];                          // interruttori dei servizi (es. ordini dal Piccinino)
  let sold = new Set();
  let saveTimer = null, saving = false, pending = false;

  function el(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k === "dataset") Object.assign(e.dataset, v);
      else if (k.startsWith("on") && typeof v === "function") e.addEventListener(k.slice(2), v);
      else if (!k.startsWith("on")) e.setAttribute(k, v === true ? "" : String(v));
    }
    kids.flat().forEach(k => k != null && e.append(k instanceof Node ? k : String(k)));
    return e;
  }

  async function call(body) {
    const res = await fetch("/api/gestione", {
      method: "POST", credentials: "same-origin", cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.assign(pin ? { pin } : { pass }, body))
    });
    if (res.status === 429) throw new Error("Troppi tentativi: aspetta un minuto.");
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(d.error || "Errore del server."); e.status = res.status; throw e; }
    return d;
  }

  function status(text, kind) {
    const s = $("admStatus");
    s.textContent = text;
    s.className = "adm-status" + (kind ? " " + kind : "");
  }

  const isSwitch = (id) => switches.some(s => s.id === id);
  function countText() {
    const n = [...sold].filter(id => !isSwitch(id)).length;
    return n ? `${n} ${n === 1 ? "prodotto esaurito" : "prodotti esauriti"}` : "Tutto disponibile";
  }
  const stateText = (id) => isSwitch(id) ? (sold.has(id) ? "Fermi" : "Attivi") : (sold.has(id) ? "Esaurito" : "Disponibile");

  function renderSwitches() {
    $("admSwitches").replaceChildren(...switches.map(x =>
      el("button", { type: "button", class: "adm-item", "aria-pressed": String(sold.has(x.id)), dataset: { id: x.id },
        onclick: (e) => toggle(x.id, e.currentTarget) },
        el("span", { class: "adm-name", text: x.label }),
        el("span", { class: "adm-switch", "aria-hidden": "true" }),
        el("span", { class: "adm-state", text: stateText(x.id) }))));
  }

  function render() {
    renderSwitches();
    const q = $("admSearch").value.trim().toLowerCase();
    let shown = 0;
    $("admList").replaceChildren(...catalog.map(g => {
      const items = g.items.filter(x => !q || x.label.toLowerCase().includes(q));
      shown += items.length;
      if (!items.length) return null;
      return el("div", { class: "adm-group" },
        el("h2", { class: "adm-group-title", text: g.title }),
        el("div", { class: "adm-items" }, items.map(x =>
          el("button", { type: "button", class: "adm-item", "aria-pressed": String(sold.has(x.id)), dataset: { id: x.id },
            onclick: (e) => toggle(x.id, e.currentTarget) },
            el("span", { class: "adm-name", text: x.label }),
            el("span", { class: "adm-switch", "aria-hidden": "true" }),
            el("span", { class: "adm-state", text: stateText(x.id) }))
        )));
    }).filter(Boolean));
    $("admCount").textContent = countText();
    if (!shown) $("admList").append(el("p", { class: "adm-empty", text: "Nessun prodotto con questo nome." }));
  }

  function toggle(id, btn) {
    if (sold.has(id)) sold.delete(id); else sold.add(id);
    btn.setAttribute("aria-pressed", String(sold.has(id)));
    btn.querySelector(".adm-state").textContent = stateText(id);
    $("admCount").textContent = countText();
    scheduleSave();
  }

  function scheduleSave() {
    status("Modifiche da salvare…");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 500);       // più tocchi ravvicinati = un solo salvataggio
  }

  async function save() {
    if (saving) { pending = true; return; }
    saving = true;
    status("Salvataggio…");
    try {
      const d = await call({ ids: [...sold] });
      sold = new Set(d.ids);
      status("Salvato ✓ Il sito è aggiornato", "ok");
    } catch (e) {
      status(e.message + " Le modifiche non sono salvate.", "err");
      if (e.status === 401) { logout(); showLoginError(e.message); }
    } finally {
      saving = false;
      if (pending) { pending = false; save(); }
    }
  }

  function passUntil() {
    const exp = Number((pass || "").split(".")[0]);
    return exp ? new Date(exp).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" }) : "";
  }

  function openPanel(d) {
    catalog = Array.isArray(d.catalog) ? d.catalog : [];
    switches = Array.isArray(d.switches) ? d.switches : [];
    sold = new Set(Array.isArray(d.ids) ? d.ids : []);
    $("admLogin").hidden = true;
    $("admPanel").hidden = false;
    $("admPin").value = "";
    $("admOut").textContent = pass ? "Esci e dimentica questo tablet" : "Esci";
    status(pass ? `Tablet ricordato fino al ${passUntil()}` : "");
    render();
  }

  function logout() {
    pin = "";
    pass = "";
    clearPass();
    catalog = [];
    sold = new Set();
    $("admPanel").hidden = true;
    $("admLogin").hidden = false;
    if (typeof showTab === "function") showTab(false);
    $("admPin").value = "";
    $("admPin").focus();
  }

  $("admLogin").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("admLoginError");
    err.hidden = true;
    pin = $("admPin").value;
    pass = "";
    $("admEnter").disabled = true;
    try {
      const d = await call({ ricorda: $("admRemember").checked });
      if (typeof d.pass === "string" && d.pass) {
        pass = d.pass;
        savePass(pass);
        pin = "";                                // da qui in poi basta il pass: il PIN esce dalla memoria
      } else {
        clearPass();
      }
      openPanel(d);
    } catch (ex) {
      pin = "";
      err.textContent = ex.message;
      err.hidden = false;
    } finally {
      $("admEnter").disabled = false;
    }
  });
  function showLoginError(text) {
    const err = $("admLoginError");
    err.textContent = text;
    err.hidden = false;
  }

  // Tablet ricordato: si entra da soli, senza PIN
  if (pass) {
    $("admEnter").disabled = true;
    call({}).then(openPanel).catch((ex) => {
      if (ex.status === 401) { pass = ""; clearPass(); }
      showLoginError(ex.message);
    }).finally(() => { $("admEnter").disabled = false; });
  }

  $("admSearch").addEventListener("input", render);
  let confirmAll = false;
  $("admAll").addEventListener("click", (e) => {
    if (![...sold].some(id => !isSwitch(id))) return;
    if (!confirmAll) { confirmAll = true; e.currentTarget.textContent = "Tocca di nuovo per confermare"; setTimeout(() => { confirmAll = false; $("admAll").textContent = "Rimetti tutto disponibile"; }, 3000); return; }
    confirmAll = false;
    e.currentTarget.textContent = "Rimetti tutto disponibile";
    sold = new Set([...sold].filter(isSwitch));      // i servizi fermati a mano restano fermi
    render();
    scheduleSave();
  });
  $("admOut").addEventListener("click", logout);

  // ---------------- Statistiche (anonime) ----------------
  let statsDays = 7, statsBusy = false;
  const eur = (n) => "€ " + Number(n || 0).toFixed(2).replace(".", ",");
  const MODE_NAMES = { asporto: "Asporto", tavolo: "Al tavolo", domicilio: "A domicilio", piccinino: "Al Piccinino" };
  const POKE_GROUPS = ["BASI", "PROTEINE", "VEGGY", "SALSE", "TOPPING", "CONDIMENTI"];

  function showTab(stats) {
    $("tabSold").setAttribute("aria-pressed", String(!stats));
    $("tabStats").setAttribute("aria-pressed", String(stats));
    $("admSoldView").hidden = stats;
    $("admStatsView").hidden = !stats;
    $("admAll").hidden = stats;
    $("admTitle").textContent = stats ? "Statistiche" : "Prodotti esauriti";
    $("admSub").textContent = stats ? "Come stanno andando gli ordini online." : "Tocca un prodotto per segnarlo esaurito: sul sito si aggiorna subito.";
    if (stats) loadStats();
  }

  function bars(rows, label, value, fmt) {          // elenco con barre orizzontali
    const max = Math.max(1, ...rows.map(value));
    return el("div", { class: "adm-bars" }, rows.map(r => {
      const fill = el("span", { class: "adm-bar-fill" });
      fill.style.width = Math.max(3, Math.round(value(r) / max * 100)) + "%";
      return el("div", { class: "adm-bar-row" },
        el("span", { class: "adm-bar-label", text: label(r) }),
        el("span", { class: "adm-bar-track" }, fill),
        el("span", { class: "adm-bar-val", text: fmt ? fmt(r) : String(value(r)) }));
    }));
  }
  const box = (title, ...kids) => el("div", { class: "adm-stat-box info-card" }, el("h2", { class: "adm-group-title", text: title }), ...kids);

  function renderStats(d) {
    const body = $("admStatsBody");
    if (!d.attive) {
      body.replaceChildren(el("p", { class: "adm-empty", text: "Le statistiche non sono ancora attive: manca il collegamento all'archivio D1 su Cloudflare." }));
      return;
    }
    if (!d.ordini) {
      body.replaceChildren(el("p", { class: "adm-empty", text: "Nessun ordine in questo periodo." }));
      return;
    }
    const kids = [];
    kids.push(el("div", { class: "adm-cards" },
      el("div", { class: "adm-card" }, el("span", { text: "Ordini" }), el("strong", { text: String(d.ordini) })),
      el("div", { class: "adm-card" }, el("span", { text: "Incasso" }), el("strong", { text: eur(d.incasso) })),
      el("div", { class: "adm-card" }, el("span", { text: "Scontrino medio" }), el("strong", { text: eur(d.incasso / d.ordini) }))));
    if (d.giornoTop && d.giorni > 1) {
      const [y, m, g] = d.giornoTop.giorno.split("-");
      kids.push(el("p", { class: "adm-hint", text: `Giorno con più ordini: ${g}/${m}/${y} (${d.giornoTop.ordini})` }));
    }
    kids.push(box("Modalità", bars(d.modalita, r => MODE_NAMES[r.modalita] || r.modalita, r => r.ordini, r => `${r.ordini} · ${eur(r.incasso)}`)));
    const poke = d.prodotti.filter(p => p.prodotto === "Poké");
    if (poke.length) kids.push(box("Poké per misura", bars(poke, r => r.variante, r => r.quantita)));
    kids.push(box("Prodotti più ordinati", bars(d.prodotti.slice(0, 12), r => r.prodotto + (r.variante && r.prodotto !== "Poké" ? " · " + r.variante : r.prodotto === "Poké" ? " " + r.variante : ""), r => r.quantita)));
    const groups = {};
    d.scelte.forEach(s => (groups[s.gruppo] = groups[s.gruppo] || []).push(s));
    const order = [...POKE_GROUPS.filter(g => groups[g]), ...Object.keys(groups).filter(g => !POKE_GROUPS.includes(g) && g !== "POSATE").sort()];
    if (order.length) {
      kids.push(box("Ingredienti e scelte più frequenti", ...order.map(g => el("div", { class: "adm-sub-group" },
        el("h3", { class: "adm-sub-title", text: g.charAt(0) + g.slice(1).toLowerCase() }),
        bars(groups[g].slice(0, 6), r => r.voce, r => r.volte)))));
    }
    if (d.ore.length) {
      const min = Math.min(...d.ore.map(o => o.ora)), max = Math.max(...d.ore.map(o => o.ora));
      const by = new Map(d.ore.map(o => [o.ora, o.ordini]));
      const top = Math.max(1, ...d.ore.map(o => o.ordini));
      const cols = [];
      for (let h = min; h <= max; h++) {
        const v = by.get(h) || 0;
        const fill = el("span", { class: "adm-col-fill" });
        fill.style.height = (v ? Math.max(4, Math.round(v / top * 100)) : 0) + "%";
        cols.push(el("div", { class: "adm-col", title: `${h}:00 – ${v} ordini` },
          el("span", { class: "adm-col-val", text: v ? String(v) : "" }), el("span", { class: "adm-col-track" }, fill), el("span", { class: "adm-col-lbl", text: String(h) })));
      }
      kids.push(box("Ordini per ora", el("div", { class: "adm-cols" }, cols)));
    }
    body.replaceChildren(...kids);
  }

  async function loadStats() {
    if (statsBusy) return;
    statsBusy = true;
    const st = $("admStatsStatus");
    st.textContent = "Caricamento…";
    st.className = "adm-status";
    try {
      renderStats(await call({ stats: statsDays }));
      st.textContent = "";
    } catch (e) {
      st.textContent = e.message;
      st.className = "adm-status err";
      if (e.status === 401) { logout(); showLoginError(e.message); }
    } finally { statsBusy = false; }
  }

  $("tabSold").addEventListener("click", () => showTab(false));
  $("tabStats").addEventListener("click", () => showTab(true));
  $("admRange").addEventListener("click", (e) => {
    const b = e.target.closest("[data-days]");
    if (!b) return;
    statsDays = Number(b.dataset.days);
    $("admRange").querySelectorAll("[data-days]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    loadStats();
  });
})();
