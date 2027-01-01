// Lo spazio dove scrivere a destra del «+» (#4023), per la fila della finestra e per quella a schermo intero. Qui il
// campo e dove sta; di chi è un tasto, dove porta il testo e cosa apre lo decide src/main/scriviNellaFila.js.
(() => {
  'use strict';
  const api = window.filoScrivi;
  const spazio = document.querySelector('.tab-drag-spacer');
  const nuova = document.querySelector('.tab-new');
  if (!api || !spazio || !nuova) return;
  const ICONS = window.SN_ICONS || {};
  const segno = window.SN_TESTO_DI_ALTRI.crea();

  // Sotto questa misura il testo e la sua destinazione non si leggono: il campo si allarga verso sinistra.
  const COMODO = 300;
  const INTERO = !!document.getElementById('esci');

  const zona = document.createElement('div');
  zona.className = 'scrivi';
  const campo = document.createElement('input');
  campo.type = 'text';
  campo.className = 'scrivi-campo';
  campo.spellcheck = false;
  campo.autocomplete = 'off';
  // Vuoto per il CSS, non per chi guarda: da vuoto il campo prende tutto lo spazio.
  campo.placeholder = ' ';
  campo.setAttribute('aria-label', 'Scrivi un sito, una ricerca o una domanda: Invio apre una scheda nuova');
  const dove = document.createElement('button');
  dove.type = 'button';
  dove.tabIndex = -1;
  dove.className = 'scrivi-dove';
  dove.hidden = true;
  const icona = document.createElement('span');
  icona.className = 'scrivi-icona';
  const nome = document.createElement('span');
  nome.className = 'scrivi-nome';
  const host = document.createElement('span');
  host.className = 'scrivi-host';
  dove.append(icona, nome, host);
  zona.append(campo, dove);
  spazio.append(zona);

  let modo = 'puntatore';
  let daFuori = false;
  let giro = 0;

  const pieno = () => campo.value !== '';
  const aFuoco = () => document.activeElement === campo;

  // ── Misure ───────────────────────────────────────────────────────────────

  // Un pezzo della fila resta sempre per afferrare la finestra, tranne mentre si scrive.
  function posa() {
    const w = spazio.clientWidth;
    const usato = aFuoco() || pieno();
    // Lasciato a metà torna nel suo spazio, per piccolo che sia: non copre il «+» e le schede a chi fa altro.
    const stretto = aFuoco() && w < COMODO;
    zona.classList.toggle('stretto', stretto);
    zona.classList.toggle('usato', usato);
    zona.classList.toggle('posato', usato && !aFuoco() && w < COMODO);
    // A schermo intero la finestra non si sposta: lo spazio è tutto per scrivere.
    const aRiposo = INTERO ? w : Math.max(w * 0.6, Math.min(w - 60, Math.max(360, w * 0.5)));
    zona.style.width = `${Math.round(stretto ? COMODO : usato ? Math.max(aRiposo, w - 40) : aRiposo)}px`;
    scorre();
  }
  // Un testo più lungo dello spazio scorre, e il bordo sfumato dice che continua.
  function scorre() {
    const oltre = campo.scrollWidth - campo.clientWidth;
    campo.classList.toggle('prima', campo.scrollLeft > 1);
    campo.classList.toggle('dopo', oltre - campo.scrollLeft > 1);
  }
  new ResizeObserver(posa).observe(spazio);
  campo.addEventListener('scroll', scorre);

  // ── Il puntatore ─────────────────────────────────────────────────────────

  // Conta solo un puntatore che si muove: una scheda nuova sposta il «+» sotto un puntatore fermo, e chi l'ha appena
  // cliccato ci sta ancora scrivendo.
  let sopra = '';
  let ultimo = '';
  function passa(e) {
    const punto = `${e.screenX},${e.screenY}`;
    if (e.type === 'pointermove' && punto === ultimo) return;
    ultimo = punto;
    const t = e.target instanceof Element ? e.target : null;
    di(t && nuova.contains(t) ? 'piu' : t && zona.contains(t) ? 'spazio' : '');
  }
  function di(ora) {
    if (ora === sopra) return;
    sopra = ora;
    api.manda('sopra', { dove: ora });
  }
  document.addEventListener('pointermove', passa, { capture: true, passive: true });
  document.addEventListener('pointerdown', passa, { capture: true, passive: true });
  document.documentElement.addEventListener('pointerleave', () => di(''));

  // ── Il campo ─────────────────────────────────────────────────────────────

  function cambiato(tipo) {
    daFuori = segno.dopoInput(tipo, campo.value, daFuori);
    giro += 1;
    if (!pieno()) mostraDove(null);
    posa();
    api.manda('testo', { testo: campo.value, daFuori, giro });
  }
  campo.addEventListener('input', (e) => cambiato(e.inputType || ''));
  campo.addEventListener('focus', () => { posa(); api.manda('fuoco', { on: true }); });
  campo.addEventListener('blur', () => { posa(); api.manda('fuoco', { on: false, documento: document.hasFocus() }); });

  // Con execCommand la cancellazione entra fra le azioni che Ctrl/Cmd+Z annulla; assegnare `value` le butta tutte.
  function scrivi(testo) {
    campo.focus();
    campo.select();
    if (testo) document.execCommand('insertText', false, testo); else document.execCommand('delete');
  }
  function invio() {
    if (!campo.value.trim()) return;
    api.manda('invio', { testo: campo.value, daFuori });
    // Subito, senza aspettare il main: un secondo Invio battuto in fretta non deve trovare lo stesso testo.
    scrivi('');
  }
  function esci() {
    const aveva = pieno();
    if (aveva) scrivi('');
    campo.blur();
    api.manda('esci', { svuotato: aveva });
  }
  function alternative(altro) {
    const r = zona.getBoundingClientRect();
    api.manda('alternative', { testo: campo.value, daFuori, x: r.left, y: r.bottom, ...altro });
  }
  campo.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Enter') { e.preventDefault(); if (!e.repeat) invio(); }
    else if (e.key === 'Escape') { e.preventDefault(); esci(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); if (pieno()) alternative(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (!pieno()) alternative({ ultimo: true }); }
  });
  campo.addEventListener('contextmenu', (e) => {
    if (!pieno()) return;
    e.preventDefault();
    e.stopPropagation();
    api.manda('menu', { x: e.clientX, y: e.clientY, selezione: campo.selectionEnd > campo.selectionStart });
  });

  // Da vuoto è ancora la barra della finestra; a schermo intero non c'è niente da ingrandire.
  campo.addEventListener('dblclick', () => { if (!pieno() && window.filoShell) window.filoShell.window.toggleMaximize(); });

  // Col cursore già sulla barra (dopo un clic sul «+») la lettera non passa dal main: basta dare il cursore al campo.
  window.addEventListener('keydown', (e) => {
    if (modo !== 'puntatore' || !sopra || aFuoco() || e.defaultPrevented || e.repeat || e.isComposing) return;
    if (document.activeElement && document.activeElement.matches('input, textarea, [contenteditable="true"]')) return;
    const altGr = e.getModifierState('AltGraph');
    if (([...e.key].length === 1 && /[\p{L}\p{N}]/u.test(e.key) && (altGr || !(e.ctrlKey || e.metaKey || e.altKey)))
      || ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'v')) daCapo();
  }, true);
  function daCapo() { campo.focus(); campo.select(); }
  zona.addEventListener('mousedown', (e) => { if (e.target === zona && e.button === 0) { e.preventDefault(); allaFine(); } });
  function allaFine() {
    campo.focus();
    campo.setSelectionRange(campo.value.length, campo.value.length);
  }

  // ── La destinazione ──────────────────────────────────────────────────────

  function mostraDove(d) {
    dove.hidden = !d;
    if (!d) return;
    nome.textContent = d.nome;
    host.textContent = d.host ? `· ${d.host}` : '';
    host.hidden = !d.host;
    dove.dataset.tip = d.url || 'Invio lo chiede a Filo in una scheda nuova';
    icona.replaceChildren();
    if (typeof d.icona === 'string' && d.icona.startsWith('data:image/')) {
      const img = document.createElement('img');
      img.alt = '';
      img.src = d.icona;
      icona.append(img);
    } else icona.innerHTML = (d.tipo === 'filo' ? ICONS.help : ICONS.globe)?.(14) || '';
  }
  // Il cursore resta nel campo: il clic è un Invio.
  dove.addEventListener('mousedown', (e) => e.preventDefault());
  dove.addEventListener('click', invio);
  dove.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    api.manda('menu-dove', { testo: campo.value, daFuori, x: e.clientX, y: e.clientY });
  });

  // ── Dal main ─────────────────────────────────────────────────────────────

  api.su((cosa, d) => {
    if (cosa === 'modo') {
      modo = d.modo;
      zona.hidden = modo === 'spento';
      posa();
    } else if (cosa === 'batti') {
      if (!aFuoco()) { if (d.daCapo) daCapo(); else allaFine(); }
      for (const t of d.tasti || []) {
        if (t === 'Enter') invio();
        else if (t === 'Escape') esci();
        else if (t === 'Backspace') document.execCommand('delete');
        else document.execCommand('insertText', false, t);
      }
      api.manda('battuto', { n: d.n });
    } else if (cosa === 'dove') {
      if (d.giro === giro && pieno()) mostraDove(d.dove);
    } else if (cosa === 'svuota') {
      if (pieno()) scrivi('');
      campo.blur();
    } else if (cosa === 'lascia') {
      // La tastiera è andata alla pagina, ma per il documento il cursore è ancora qui.
      campo.blur();
    } else if (cosa === 'bozza') {
      if (d.cursore) scrivi(d.testo); else if (!aFuoco()) campo.value = d.testo;
      daFuori = d.daFuori === true;
      cambiato('');
    }
  });
  api.manda('pronta');
})();
