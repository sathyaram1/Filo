// La colonna destra della home presa da un'app (#2372 Cerca, #2396 Bluetooth): una alla volta, e il resto della colonna
// torna quando la si lascia. Uscite uguali per tutte: Esc, la X dell'app, il tasto indietro del mouse e, per chi lo
// chiede, il clic fuori dalla colonna. Non disegna le app: ognuna sta nel suo file e passa qui come si chiude.
(function (global) {
  'use strict';

  let attuale = null;
  let ascolta = false;

  // Il menu del tasto destro, una conferma o il riquadro rapido aperti sopra l'app non sono «fuori»: agiscono su di lei.
  const SOPRA = '.sn-menu, .sn-confirm-host, .sn-select-pop, .sn-tooltip';

  function esci(e) {
    if (!attuale) return;
    e.preventDefault();
    e.stopPropagation();
    attuale.chiudi();
  }

  function installa() {
    if (ascolta) return;
    ascolta = true;
    // Il tasto indietro del mouse (o della tastiera multimediale) torna alla colonna di prima, non alla pagina di prima.
    document.addEventListener('mouseup', (e) => { if (e.button === 3 && attuale) esci(e); }, true);
    document.addEventListener('auxclick', (e) => { if (e.button === 3 && attuale) { e.preventDefault(); e.stopPropagation(); } }, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'BrowserBack' && attuale) esci(e); }, true);
    document.addEventListener('pointerdown', (e) => {
      const a = attuale;
      if (!a || !a.clicFuori || e.button !== 0) return;
      const t = e.target && e.target.nodeType === 1 ? e.target : null;
      if (!t || a.colonna.contains(t) || t.closest(SOPRA)) return;
      a.chiudi();
    }, true);
  }

  // `chiudi`: la chiusura dell'app, che a sua volta chiama lascia(). `clicFuori`: un clic fuori dalla colonna la chiude
  // (Cerca no: i suoi risultati si guardano al centro, e lì si clicca).
  function prendi(nome, { host, chiudi, clicFuori = false }) {
    const colonna = host && host.closest('.dash-right');
    if (!colonna) return;
    installa();
    if (attuale && attuale.nome !== nome) attuale.chiudi();
    if (!host._colonnaEsc) {
      host._colonnaEsc = true;
      // Esc vale col fuoco dentro l'app; chi lo usa da sé (un campo che si sta rinominando, un menu) lo ferma prima.
      host.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented && attuale && attuale.host === host) esci(e); });
    }
    const prima = attuale && attuale.nome === nome;
    attuale = { nome, host, chiudi, clicFuori, colonna };
    colonna.dataset.app = nome;
    host.hidden = false;
    host.classList.add('dash-colonna-attiva');
    if (prima) return;
    // La stessa entrata per ogni app: la classe si rimette per far ripartire l'animazione.
    host.classList.remove('dash-colonna-entra');
    void host.offsetWidth;
    host.classList.add('dash-colonna-entra');
  }

  function lascia(nome) {
    if (!attuale || attuale.nome !== nome) return;
    const { host, colonna } = attuale;
    attuale = null;
    host.hidden = true;
    host.classList.remove('dash-colonna-attiva', 'dash-colonna-entra');
    delete colonna.dataset.app;
  }

  global.SN_DASH_COLONNA = { prendi, lascia, di: () => (attuale ? attuale.nome : null) };
})(typeof globalThis !== 'undefined' ? globalThis : self);
