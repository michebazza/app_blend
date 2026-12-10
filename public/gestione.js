// Gestione degli esauriti. Il PIN resta solo in memoria (si chiede di nuovo a ogni apertura)
// e viaggia solo verso il server del sito. Niente innerHTML: il testo resta sempre testo.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  let pin = "";
  let catalog = [];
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
      body: JSON.stringify(Object.assign({ pin }, body))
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

  function render() {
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
            el("span", { class: "adm-state", text: sold.has(x.id) ? "Esaurito" : "Disponibile" }))
        )));
    }).filter(Boolean));
    $("admCount").textContent = sold.size ? `${sold.size} ${sold.size === 1 ? "prodotto esaurito" : "prodotti esauriti"}` : "Tutto disponibile";
    if (!shown) $("admList").append(el("p", { class: "adm-empty", text: "Nessun prodotto con questo nome." }));
  }

  function toggle(id, btn) {
    if (sold.has(id)) sold.delete(id); else sold.add(id);
    btn.setAttribute("aria-pressed", String(sold.has(id)));
    btn.querySelector(".adm-state").textContent = sold.has(id) ? "Esaurito" : "Disponibile";
    $("admCount").textContent = sold.size ? `${sold.size} ${sold.size === 1 ? "prodotto esaurito" : "prodotti esauriti"}` : "Tutto disponibile";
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
      if (e.status === 401) logout();
    } finally {
      saving = false;
      if (pending) { pending = false; save(); }
    }
  }

  function logout() {
    pin = "";
    catalog = [];
    sold = new Set();
    $("admPanel").hidden = true;
    $("admLogin").hidden = false;
    $("admPin").value = "";
    $("admPin").focus();
  }

  $("admLogin").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("admLoginError");
    err.hidden = true;
    pin = $("admPin").value;
    $("admEnter").disabled = true;
    try {
      const d = await call({});
      catalog = Array.isArray(d.catalog) ? d.catalog : [];
      sold = new Set(Array.isArray(d.ids) ? d.ids : []);
      $("admLogin").hidden = true;
      $("admPanel").hidden = false;
      $("admPin").value = "";
      status("");
      render();
    } catch (ex) {
      pin = "";
      err.textContent = ex.message;
      err.hidden = false;
    } finally {
      $("admEnter").disabled = false;
    }
  });
  $("admSearch").addEventListener("input", render);
  let confirmAll = false;
  $("admAll").addEventListener("click", (e) => {
    if (!sold.size) return;
    if (!confirmAll) { confirmAll = true; e.currentTarget.textContent = "Tocca di nuovo per confermare"; setTimeout(() => { confirmAll = false; $("admAll").textContent = "Rimetti tutto disponibile"; }, 3000); return; }
    confirmAll = false;
    e.currentTarget.textContent = "Rimetti tutto disponibile";
    sold.clear();
    render();
    scheduleSave();
  });
  $("admOut").addEventListener("click", logout);
})();
