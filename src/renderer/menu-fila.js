// I menu del tasto destro della fila delle schede che non sono della linguetta né del «+» (#2097): il vuoto della fila,
// il segno dell'incognito, i pulsanti della finestra. Un punto della shell senza menu suo apre quello della fila, mai
// niente. Voci a icone (patterns/il-tasto-destro-e-a-icone.md); le esegue chi riceve `fila:<azione>`.

(function (g) {
  'use strict';

  // La stessa voce del «+» (#1695): spenta, al suo posto, quando non c'è niente da riaprire.
  const vocePerRiaprire = (ci) => (ci
    ? { label: 'Riapri scheda chiusa', verbo: 'reopen', action: 'reopen-closed-tab' }
    : { label: 'Riapri scheda chiusa', verbo: 'reopen', disabled: true });

  function vociFila(ciSonoChiuse) {
    return [
      { type: 'griglia', oggetto: 'fila' },
      { label: 'Nuova scheda', verbo: 'add', action: 'fila:nuova' },
      vocePerRiaprire(ciSonoChiuse),
      { label: 'Barra laterale', verbo: 'openPanel', action: 'fila:barra' },
    ];
  }

  function vociIncognito() {
    return [
      { type: 'griglia', oggetto: 'incognito' },
      { label: 'Chiudi la finestra in incognito', verbo: 'close', action: 'fila:chiudi-finestra' },
      { label: 'Apri una finestra normale', verbo: 'newWindow', action: 'fila:finestra-normale' },
    ];
  }

  // `nomi`: come si chiamano adesso i due pulsanti (il quadrato a schermo intero esce, #1343).
  function vociFinestra(nomi = {}) {
    return [
      { type: 'griglia', oggetto: 'finestra' },
      { label: String(nomi.riduci || 'Minimizza'), verbo: 'minimize', action: 'fila:riduci' },
      { label: String(nomi.ingrandisci || 'Massimizza'), verbo: 'maximize', action: 'fila:ingrandisci' },
      { label: 'Chiudi la finestra', verbo: 'close', action: 'fila:chiudi-finestra' },
      { label: 'Esci da Filo', verbo: 'quit', action: 'fila:esci' },
    ];
  }

  // Lo spazio accanto al «+» da vuoto è ancora fila: col testo il suo menu se lo apre lui (#4023).
  const scrivibile = (t) => t instanceof Element && !!t.closest('input:not(.scrivi-campo),textarea, select, [contenteditable=""], [contenteditable="true"]');

  // Quale menu vale per il punto cliccato, se nessuno se l'è già preso. Vale anche per la fila a schermo intero, che
  // segna i suoi pulsanti della finestra con `data-menu`.
  function menuPer(t) {
    if (!(t instanceof Element)) return 'fila';
    if (t.closest('#incognito-badge')) return 'incognito';
    if (t.closest('.window-controls, [data-menu="finestra"]')) return 'finestra';
    return 'fila';
  }

  // api: window.filoShell. nomiFinestra(): i nomi di adesso dei pulsanti della finestra.
  function collega(doc, { api, nomiFinestra = () => ({}) }) {
    let giro = 0;
    async function apri(cosa, x, y) {
      const mio = ++giro;
      let voci;
      if (cosa === 'incognito') voci = vociIncognito();
      else if (cosa === 'finestra') voci = vociFinestra(nomiFinestra());
      else {
        let ci = false;
        try { ci = !!(await api.tabs.ciSonoChiuse()); } catch (_) { ci = false; }
        if (mio !== giro) return;
        voci = vociFila(ci);
      }
      api.popupMenu(voci, Math.round(x), Math.round(y));
    }
    // In bolla: chi ha un menu suo (la scheda, il «+», la maniglia, una riga) l'ha già aperto e ha fermato il default.
    doc.addEventListener('contextmenu', (e) => {
      if (e.defaultPrevented || !e.isTrusted || scrivibile(e.target)) return;
      e.preventDefault();
      apri(menuPer(e.target), e.clientX, e.clientY);
    });
    if (api.onMenuAction) {
      api.onMenuAction((action) => {
        const a = String(action || '');
        if (a === 'fila:nuova') api.tabs.open('filo://newtab/', 'tasto_destro_altro');
        else if (a === 'fila:barra') api.barra?.commuta('tasto_destro_altro');
        else if (a === 'fila:chiudi-finestra') api.window.close();
        else if (a === 'fila:finestra-normale') api.window.apriNormale();
        else if (a === 'fila:riduci') api.window.minimize();
        else if (a === 'fila:ingrandisci') api.window.toggleMaximize();
        else if (a === 'fila:esci') api.window.esciDaFilo();
      });
    }
    return { apri };
  }

  g.SN_MENU_FILA = { vocePerRiaprire, vociFila, vociIncognito, vociFinestra, menuPer, collega };
})(typeof globalThis !== 'undefined' ? globalThis : self);
