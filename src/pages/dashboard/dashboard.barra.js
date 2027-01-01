// La chat accanto quando è solo la barra (#4303): la casella in una striscia sopra la pagina, col testo di ogni scheda e la
// riga piccola sopra il campo. Quando si apre, dove va e chi la chiude lo decide il main (src/main/scriviOvunque.js).
// Regole: patterns/la-barra-dei-tasti-chiede-alla-pagina.md

'use strict';

let barraAccesa = false;
// Nessuna nella home.
let barra = null;

function avviaBarra() {
  const radice = document.documentElement;
  const manda = (op, dati) => { send({ type: MSG.CHAT_ACCANTO_BARRA, op, ...dati }).catch(() => {}); };
  const riga = document.createElement('div');
  riga.className = 'dash-barra-riga';
  riga.hidden = true;
  inputForm.insertBefore(riga, inputEl);

  // Il testo di ogni scheda finché la sua barra è aperta; `null` è quello della chat a colonna. Senza scheda ancora, le
  // lettere arrivate mentre la pagina nasceva sono della prima che si nomina.
  const bozze = new Map();
  let scheda;
  // Chiusa con una domanda dentro: la volta dopo si può riprendere.
  let lasciato = '';
  let casella = false;
  let proponi = '';
  let piu = 0;

  const vuoto = () => !inputEl.value.trim() && !pendingImages.length && !pendingFiles.length && !inArrivo.length
    && !riferimenti.length && !Rispondi.commenti() && !(Gettoni && Gettoni.schede().length);
  const prendi = () => { const c = vuoto() ? null : prendiComposizione(inputEl.value); if (!c) bozzaPartita(); return c; };
  function serba() {
    const c = prendi();
    if (c) bozze.set(scheda, c); else bozze.delete(scheda);
  }
  function riporta() {
    const c = bozze.get(scheda);
    bozze.delete(scheda);
    if (c) rimettiNellaCasella([c]);
  }

  const bottone = (testo, fa) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dash-barra-voce';
    b.textContent = testo;
    b.addEventListener('click', fa);
    return b;
  };
  function diLasciato() {
    const b = bottone('', () => {
      const t = lasciato;
      lasciato = '';
      inputEl.focus();
      inputEl.setSelectionRange(0, 0);
      document.execCommand('insertText', false, inputEl.value ? `${t} ` : t);
      inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
      dillo();
    });
    b.classList.add('dash-rif', 'dash-barra-lasciato');
    const breve = document.createElement('span');
    breve.textContent = lasciato;
    const intero = document.createElement('span');
    intero.className = 'dash-rif-anteprima';
    intero.textContent = lasciato;
    b.append(breve, intero);
    return b;
  }
  function diCasella() {
    const b = bottone('Metti nella casella', () => {
      const testo = inputEl.value;
      prendi();
      manda('metti', { testo });
    });
    for (const [quando, si] of [['mouseenter', true], ['mouseleave', false], ['focus', true], ['blur', false]]) b.addEventListener(quando, () => manda('mostra-casella', { si }));
    return b;
  }
  // Una cosa alla volta; la citazione ha il suo gettone nel campo e viene prima di tutte.
  function disegna() {
    const quale = riferimenti.length ? '' : casella && inputEl.value.trim() ? 'casella' : lasciato ? 'lasciato' : proponi ? 'proponi' : '';
    const chiave = `${quale}:${quale === 'lasciato' ? lasciato : quale === 'proponi' ? proponi : ''}`;
    if (riga.dataset.chiave === chiave) return;
    riga.dataset.chiave = chiave;
    riga.hidden = !quale;
    riga.replaceChildren(...(quale === 'casella' ? [diCasella()] : quale === 'lasciato' ? [diLasciato()] : quale === 'proponi' ? [bottone(proponi, () => manda('spegni'))] : []));
  }

  // Quanto è alta la striscia: dal bordo basso fino a ciò che si vede più in alto.
  let detta = '';
  function dillo() {
    if (!barraAccesa) return;
    piu = Math.max(piu, inputEl.value.trim().length);
    disegna();
    const grande = lightboxEl && lightboxEl.classList.contains('open');
    const cima = Math.min(...[inputForm, ...inputForm.querySelectorAll('.dash-rif-anteprima')]
      .map((el) => el.getBoundingClientRect()).filter((r) => r.height).map((r) => r.top));
    const stato = { vuota: vuoto(), altezza: grande ? 20000 : Number.isFinite(cima) ? Math.ceil(innerHeight - cima) + 12 : 0 };
    const nuova = JSON.stringify(stato);
    if (nuova === detta) return;
    detta = nuova;
    manda('stato', stato);
  }
  const poi = () => requestAnimationFrame(dillo);
  new ResizeObserver(dillo).observe(inputForm);
  for (const t of ['mouseover', 'mouseout', 'focusin', 'focusout']) inputForm.addEventListener(t, poi);
  new MutationObserver(poi).observe(document.body, { childList: true, subtree: false });
  document.addEventListener('click', poi);

  function modo(si) {
    if (barraAccesa === si) return;
    barraAccesa = si;
    radice.classList.toggle('dash-barra', si);
    // Niente parte da qui prima di Invio, nemmeno verso chi corregge.
    if (si) inputEl.setAttribute('spellcheck', 'false'); else inputEl.removeAttribute('spellcheck');
    detta = '';
    if (!si) riga.hidden = true;
    riga.dataset.chiave = '';
  }
  function vai(id) {
    if (id === scheda) return;
    if (scheda !== undefined) serba();
    scheda = id;
    riporta();
    dillo();
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type !== MSG.CHAT_ACCANTO_BARRA) return;
    if (msg.op === 'modo') {
      // Diventata una colonna, quello che c'è nella casella resta lì.
      if (!msg.barra) { if (vuoto()) { scheda = null; riporta(); } else scheda = null; }
      modo(msg.barra === true);
      dillo();
    } else if (msg.op === 'scheda') vai(String(msg.id));
    else if (msg.op === 'aperta') {
      casella = msg.casella === true;
      proponi = typeof msg.proponi === 'string' ? msg.proponi : '';
      piu = 0;
      detta = '';
      dillo();
    } else if (msg.op === 'casella') { casella = msg.si === true; dillo(); }
    else if (msg.op === 'chiusa') {
      const qui = String(msg.id) === scheda;
      const c = qui ? prendi() : bozze.get(String(msg.id));
      bozze.delete(String(msg.id));
      const t = c ? String(c.scritto || '').trim() : '';
      if (/\s/.test(t)) lasciato = t;
      if (qui) { casella = false; proponi = ''; dillo(); }
    } else if (msg.op === 'scordata') bozze.delete(String(msg.id));
    else if (msg.op === 'azione') {
      const testo = msg.su === 'citazione' ? riferimenti.map((r) => r.testo).join('\n\n') : lasciato;
      if (msg.cosa === 'copia') window.SN_AZIONI_MESSAGGIO.copiaTesto(testo);
      else if (msg.su === 'citazione') { riferimenti = []; renderImagePreviews(); }
      else lasciato = '';
      dillo();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (!barraAccesa || e.key !== 'Escape' || e.defaultPrevented || e.isComposing || (lightboxEl && lightboxEl.classList.contains('open'))) return;
    e.preventDefault();
    manda('esc', { lettere: piu });
  });
  // Il menu della pagina sarebbe tagliato dalla striscia: lo apre il main.
  window.addEventListener('contextmenu', (e) => {
    if (!barraAccesa) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const su = e.target.closest('.dash-barra-lasciato') ? 'lasciato' : e.target.closest('#imgPreviews .dash-rif') ? 'citazione' : 'campo';
    manda('menu', { su, x: e.clientX, y: e.clientY, selezione: inputEl.selectionStart !== inputEl.selectionEnd });
  }, true);

  barra = {
    dillo,
    vuota: () => barraAccesa && vuoto(),
    // Una barra con del testo in un'altra scheda: sta solo in memoria.
    altrove: () => bozze.size > 0,
    inviata() { lasciato = ''; manda('inviata'); },
    // Un comando fatto qui («/youtube.com») non ha una risposta da leggere, tranne quando scrive nella chat.
    localeFatto(bolle) { manda(bubblesEl.childElementCount > bolle || inputEl.value.trim() ? 'inviata' : 'chiudi'); },
  };
}
