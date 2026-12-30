// Preferenze → la ricerca nei documenti (#947): le cartelle in cui Filo cerca e quanto ne ha letto.
// Gli aiuti (`$`, `cifre`, «Salvato») li passa preferences.js.
(function () {
  'use strict';

  let $ = null;
  let MSG = null;
  let cifre = null;
  let flashSaved = null;

  // ── Ricerca nei documenti (#947) ─────────────────────────────────────────
  // L'elenco delle cartelle si salva a ogni gesto, fuori dai campi in sospeso. Le tre di sistema tolte restano
  // sbiadite con «Rimetti»: quello che si toglie si deve poter rimettere da qui.
  const CARTELLE_DI_SERIE = { documenti: 'Documenti', download: 'Download', scrivania: 'Scrivania' };
  let cartelleSalvate = null;
  let statoDocumenti = null;
  let giroStato = null;

  function rigaCartella(voce, { tolta = false } = {}) {
    const row = document.createElement('div');
    row.className = `mem-riga${tolta ? ' doc-tolta' : ''}`;
    row.dataset.cartella = voce;
    const t = document.createElement('span');
    t.className = 'mem-testo';
    const nome = CARTELLE_DI_SERIE[voce] || voce.split(/[\\/]/).filter(Boolean).pop() || voce;
    t.textContent = nome;
    const info = statoDocumenti && Array.isArray(statoDocumenti.cartelle)
      ? statoDocumenti.cartelle.find((c) => c.voce === voce) : null;
    const dove = document.createElement('span');
    dove.className = 'doc-dove';
    dove.textContent = tolta ? 'tolta: Filo non ci cerca'
      : (info && !info.esiste ? `${info.percorso ? `${info.percorso} · ` : ''}non c'è su questo computer`
        : (info && info.negata ? `il sistema non lascia leggere questa cartella a Filo · ${statoDocumenti.comePermesso || 'dagli il permesso nelle impostazioni del sistema'}`
          : ((info && info.percorso) || (CARTELLE_DI_SERIE[voce] ? '' : voce))));
    if (info && info.negata && !tolta) { dove.classList.add('doc-negata'); dove.title = info.percorso || ''; }
    if (dove.textContent) t.appendChild(dove);
    row.appendChild(t);
    const b = document.createElement('button');
    b.type = 'button';
    if (tolta) {
      b.className = 'doc-rimetti';
      b.textContent = 'Rimetti';
      b.title = `Cerca di nuovo in ${nome}`;
      b.addEventListener('click', () => salvaCartelle([...(cartelleSalvate || []), voce]));
    } else {
      b.className = 'mem-via';
      b.textContent = '×';
      b.title = 'Togli';
      b.setAttribute('aria-label', `Togli la cartella ${nome}`);
      b.addEventListener('click', () => salvaCartelle((cartelleSalvate || []).filter((x) => x !== voce)));
    }
    row.appendChild(b);
    return row;
  }

  function disegnaCartelle(elenco) {
    const box = $('documentiCartelle');
    if (!box) return;
    cartelleSalvate = Array.isArray(elenco) ? elenco.filter((x) => typeof x === 'string' && x.trim()) : [];
    box.textContent = '';
    if (!cartelleSalvate.length) {
      const p = document.createElement('p');
      p.className = 'sn-muted';
      p.textContent = 'Nessuna cartella: Filo non cerca fra i tuoi documenti.';
      box.appendChild(p);
    }
    for (const v of cartelleSalvate) box.appendChild(rigaCartella(v));
    for (const v of Object.keys(CARTELLE_DI_SERIE)) {
      if (!cartelleSalvate.includes(v)) box.appendChild(rigaCartella(v, { tolta: true }));
    }
    const cercate = $('documentiCercate');
    if (cercate) {
      const occasionali = statoDocumenti && Array.isArray(statoDocumenti.occasionali) ? statoDocumenti.occasionali : [];
      cercate.textContent = '';
      for (const o of occasionali) cercate.appendChild(rigaOccasionale(o));
      cercate.hidden = !occasionali.length;
    }
  }

  // #947.3 — una cartella fuori elenco in cui l'utente ha chiesto di cercare: Filo tiene quello che ne ha già letto,
  // e qui lo si vede e lo si dimentica.
  function rigaOccasionale(o) {
    const row = document.createElement('div');
    row.className = 'mem-riga doc-occasionale';
    row.dataset.occasionale = o.percorso;
    const t = document.createElement('span');
    t.className = 'mem-testo';
    t.textContent = o.nome || o.percorso;
    const dove = document.createElement('span');
    dove.className = 'doc-dove';
    const n = Number(o.documenti) || 0;
    const quanti = n === 1 ? 'un documento già letto' : `${cifre(n)} documenti già letti`;
    dove.textContent = `${o.percorso} · ci hai cercato tu · ${quanti}${o.esiste ? '' : ' · ora non c\'è'}`;
    t.appendChild(dove);
    row.appendChild(t);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mem-via';
    b.textContent = '×';
    b.title = 'Dimentica';
    b.setAttribute('aria-label', `Dimentica i documenti letti in ${o.nome || o.percorso}`);
    b.addEventListener('click', () => dimenticaCartella(b, o.percorso));
    row.appendChild(b);
    return row;
  }

  async function dimenticaCartella(b, percorso) {
    b.disabled = true;
    let r = null;
    try { r = await chrome.runtime.sendMessage({ type: MSG.DOCUMENTI_DIMENTICA, percorso }); } catch (_) { r = null; }
    const hint = $('documentiHint');
    if (hint) hint.textContent = r && r.ok && r.tolta ? 'Dimenticata' : 'Non c\'era più: ecco com\'è adesso';
    flashSaved('documentiHint');
    await caricaStatoDocumenti();
  }

  function scriviStatoDocumenti() {
    const el = $('documentiStato');
    if (!el || !statoDocumenti) return;
    const s = statoDocumenti;
    const n = Number(s.documenti) || 0;
    let t = n === 1 ? 'Un documento' : `${cifre(n)} documenti`;
    if (s.scansioni) t += `, di cui ${cifre(s.scansioni)} ${s.scansioni === 1 ? 'scansione' : 'scansioni'} senza testo`;
    if (s.inCorso && s.inCorso.totali) t += ` · ne sto leggendo ${cifre(Math.min(s.inCorso.fatti + 1, s.inCorso.totali))} di ${cifre(s.inCorso.totali)}`;
    el.textContent = cartelleSalvate && cartelleSalvate.length ? t : '';
  }

  async function caricaStatoDocumenti() {
    if (!$('documentiCartelle')) return;
    let r = null;
    try { r = await chrome.runtime.sendMessage({ type: MSG.DOCUMENTI_STATO }); } catch (_) { r = null; }
    if (!r || !r.ok) return;
    statoDocumenti = r;
    if (cartelleSalvate) disegnaCartelle(cartelleSalvate);
    scriviStatoDocumenti();
    // Mentre legge, il conto si muove: la pagina lo chiede finché il giro non finisce.
    clearTimeout(giroStato);
    if (r.inCorso && !document.hidden) giroStato = setTimeout(caricaStatoDocumenti, 1500);
  }

  async function salvaCartelle(nuovo) {
    const elenco = Array.from(new Set(nuovo));
    disegnaCartelle(elenco);
    await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { documenti: { cartelle: elenco } } });
    const hint = $('documentiHint');
    if (hint) hint.textContent = 'Salvato';
    flashSaved('documentiHint');
    setTimeout(caricaStatoDocumenti, 400);
  }

  async function aggiungiCartella() {
    let r = null;
    try { r = await chrome.runtime.sendMessage({ type: MSG.DOCUMENTI_SCEGLI_CARTELLA }); } catch (_) { r = null; }
    if (!r || !r.ok || !r.percorso) return;
    if ((cartelleSalvate || []).includes(r.percorso)) {
      const hint = $('documentiHint');
      if (hint) hint.textContent = 'Salvato';
      flashSaved('documentiHint');
      return;
    }
    await salvaCartelle([...(cartelleSalvate || []), r.percorso]);
  }

  function disegna(settings) {
    disegnaCartelle(settings.documenti && settings.documenti.cartelle);
    caricaStatoDocumenti();
  }

  function riallinea(settings) {
    const cartelle = settings.documenti && settings.documenti.cartelle;
    if (JSON.stringify(cartelle || []) !== JSON.stringify(cartelleSalvate || [])) {
      disegnaCartelle(cartelle);
      setTimeout(caricaStatoDocumenti, 400);
    }
  }

  function ascolta() {
    $('documentiAggiungi').addEventListener('click', aggiungiCartella);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) caricaStatoDocumenti(); });
  }

  window.SN_PREF_CARTELLE = {
    init(deps) { ({ $, MSG, cifre, flashSaved } = deps); },
    disegna, riallinea, ascolta,
  };
})();
