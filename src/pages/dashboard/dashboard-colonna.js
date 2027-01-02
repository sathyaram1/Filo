// La colonna destra della home presa da un'app (#2372 Cerca, #2396 Bluetooth): una alla volta, e il resto della colonna
// torna quando la si lascia. Uscite uguali per tutte: Esc, la X dell'app, Indietro (tasto del mouse, Alt+freccia, la
// barra) e, per chi lo chiede, il clic fuori dalla colonna. Non disegna le app: ognuna sta nel suo file.
(function (global) {
  'use strict';

  let attuale = null;
  let ascolta = false;
  // Un'app che prende il posto di un'altra non toglie la voce della cronologia: la sostituisce.
  let cambio = false;

  // Il menu del tasto destro, una conferma o il riquadro rapido aperti sopra l'app non sono «fuori»: agiscono su di lei.
  const SOPRA = '.sn-menu, .sn-confirm-host, .sn-select-pop, .sn-tooltip';
  const nostra = (nome) => { const s = global.history.state; return !!(s && s.filoColonna && (!nome || s.filoColonna === nome)); };
  const segna = (nome) => global.history.pushState({ ...(global.history.state || {}), filoColonna: nome }, '');
  // La voce tolta da una chiusura con Esc o la X torna indietro dopo: un'app riaperta nel frattempo non si richiude.
  let tornando = false;

  // La home la inizializza prima delle app: una ricerca aperta da ?cerca prende la colonna già durante la sua init.
  function init() {
    if (ascolta) return;
    ascolta = true;
    // Indietro arriva dal main come una voce di cronologia della pagina (window.js, app-command e swipe): qui la si apre
    // quando l'app prende la colonna, e tornarci sopra la chiude. Una voce rimasta da prima di un ricaricamento si toglie.
    if (nostra()) {
      const { filoColonna, ...resto } = global.history.state;
      global.history.replaceState(Object.keys(resto).length ? resto : null, '');
    }
    global.addEventListener('popstate', () => {
      if (tornando) { tornando = false; if (attuale) segna(attuale.nome); return; }
      if (attuale && !nostra(attuale.nome)) { attuale.daCronologia = true; attuale.chiudi(); }
    });
    document.addEventListener('pointerdown', (e) => {
      const a = attuale;
      if (!a || !a.clicFuori || e.button !== 0) return;
      const t = e.target && e.target.nodeType === 1 ? e.target : null;
      if (!t || a.colonna.contains(t) || t.closest(SOPRA)) return;
      a.chiudi();
    }, true);
    // Esc vale dovunque sia il cursore: un'app aperta a parole lo lascia nella chat. Ultimo di tutti, sulla finestra: chi
    // lo usa da sé (un campo che si rinomina, un menu, l'elenco delle app, una citazione) l'ha già preso.
    global.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || !attuale || document.querySelector(SOPRA)) return;
      e.preventDefault();
      attuale.chiudi();
    });
  }

  // `chiudi`: la chiusura dell'app, che a sua volta chiama lascia(). `clicFuori`: un clic fuori dalla colonna la chiude
  // (Cerca no: i suoi risultati si guardano al centro, e lì si clicca).
  function prendi(nome, { host, chiudi, clicFuori = false }) {
    const colonna = host && host.closest('.dash-right');
    if (!colonna) return;
    init();
    if (attuale && attuale.nome === nome) return;
    if (attuale) {
      cambio = true;
      try { attuale.chiudi(); } finally { cambio = false; }
    }
    if (!host._colonnaEsc) {
      host._colonnaEsc = true;
      // Esc vale col fuoco dentro l'app; chi lo usa da sé (un campo che si rinomina, un menu) lo ferma prima.
      host.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || e.defaultPrevented || !attuale || attuale.host !== host) return;
        e.preventDefault();
        e.stopPropagation();
        attuale.chiudi();
      });
    }
    attuale = { nome, host, chiudi, clicFuori, colonna };
    if (!tornando) {
      if (nostra()) global.history.replaceState({ ...global.history.state, filoColonna: nome }, '');
      else segna(nome);
    }
    colonna.dataset.app = nome;
    host.hidden = false;
    global.SN_DASH_BARRA_APP.appPresa(nome);
    // La stessa entrata per ogni app: la classe si rimette per far ripartire l'animazione.
    host.classList.remove('dash-colonna-entra');
    void host.offsetWidth;
    host.classList.add('dash-colonna-attiva', 'dash-colonna-entra');
  }

  function lascia(nome) {
    if (!attuale || attuale.nome !== nome) return;
    const { host, colonna, daCronologia } = attuale;
    attuale = null;
    host.hidden = true;
    host.classList.remove('dash-colonna-attiva', 'dash-colonna-entra');
    delete colonna.dataset.app;
    if (!cambio && !daCronologia && nostra(nome)) { tornando = true; global.history.back(); }
    if (!cambio) global.SN_DASH_BARRA_APP.appLasciata();
  }

  global.SN_DASH_COLONNA = { init, prendi, lascia, chiudi: () => { if (attuale) attuale.chiudi(); }, di: () => (attuale ? attuale.nome : null), inCambio: () => cambio };
})(typeof globalThis !== 'undefined' ? globalThis : self);
