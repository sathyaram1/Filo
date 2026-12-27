// Il nome di un tasto al passaggio del puntatore (`data-tip`), una volta sola per la barra della finestra e per la fila
// a schermo intero (#2097): quando compare, sopra quale punto, quando se ne va. Lo disegna una finestrella del main
// (src/main/popup-tooltip.js), che lo tiene dentro la finestra: la shell non disegna sopra la pagina.

(function (g) {
  'use strict';

  const MS_DI_SERIE = 350;

  // mostra(testo, x, y) e nascondi(): verso il main. token(): l'aspetto scelto dall'utente. testo(el): il nome, vuoto
  // se non serve. prima(): subito prima di mostrarlo, nello stesso istante.
  function collega(doc, { mostra, nascondi, token = () => ({}), testo = (el) => el.dataset.tip || '', prima = () => {} }) {
    const T = g.SN_THEME_TOKENS;
    let attesa = null;
    let sopra = null;

    // Il token `fumetto.ritardo`, lo stesso del fumetto nelle pagine (src/shared/suggerimento.js).
    function ritardo() {
      const ms = T && T.durataMs ? T.durataMs(T.effectiveValue('fumetto.ritardo', token())) : NaN;
      return Number.isFinite(ms) ? ms : MS_DI_SERIE;
    }
    function lascia() {
      if (attesa) { clearTimeout(attesa); attesa = null; }
      if (sopra) nascondi();
      sopra = null;
    }
    const sotto = (e) => (e.target instanceof Element ? e.target.closest('[data-tip]') : null);
    function entra(e) {
      const el = sotto(e);
      if (el === sopra) return;
      // Un elemento tolto dal ridisegno non riceve mouseout: il suo nome resterebbe appeso.
      if (!el) { if (sopra && !sopra.isConnected) lascia(); return; }
      lascia();
      sopra = el;
      attesa = setTimeout(() => {
        const t = el.isConnected ? testo(el) : '';
        if (!t) return;
        const r = el.getBoundingClientRect();
        prima();
        mostra(t, Math.round(r.left + r.width / 2 - 60), Math.round(r.bottom + 6));
      }, ritardo());
    }
    function esce(e) {
      const el = sotto(e);
      if (el && el === sopra && (!e.relatedTarget || !el.contains(e.relatedTarget))) lascia();
    }
    // Anche gli eventi `pointer`: su un tasto spento arrivano quelli, non sempre quelli del mouse.
    for (const t of ['mouseover', 'pointerover']) doc.addEventListener(t, entra);
    for (const t of ['mouseout', 'pointerout']) doc.addEventListener(t, esce);
    doc.addEventListener('mousedown', lascia, true);
    g.addEventListener('blur', lascia);
    return { ritardo };
  }

  g.SN_NOMI_TASTI = { collega };
})(typeof globalThis !== 'undefined' ? globalThis : self);
