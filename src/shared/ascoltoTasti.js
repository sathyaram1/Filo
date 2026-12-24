// Una riga che ascolta i tasti per farne una scorciatoia: uguale nel menu di un'icona e nelle due liste delle Preferenze
// (#2556). Solo l'ascolto: quali tasti valgono lo decidono SN_TASTI e SN_COMBINAZIONI.

(function (global) {
  'use strict';

  // Il main lascia arrivare i suoi tasti al più per un minuto: finché la riga ascolta glielo si richiede.
  const RINNOVO_MS = 20000;

  // `chiedi(attivo)`: al main, che non si prenda i tasti. `tasto(e)` e `rilascio(e)`: un tasto da leggere, già tolto alla
  // pagina. `esci()`: Esc o Tab. `fuori()`: la finestra ha perso il fuoco. Torna la funzione che smette.
  function apri({ chiedi, tasto, rilascio, esci, fuori }) {
    const radice = document.documentElement;
    const zitto = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
    const giu = (e) => {
      if (!e.isTrusted) return;
      zitto(e);
      if (e.isComposing) return;
      const libero = !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey;
      if (libero && (e.key === 'Escape' || e.key === 'Tab')) { esci(); return; }
      tasto(e);
    };
    const su = (e) => { zitto(e); if (rilascio) rilascio(e); };
    // Ctrl+Z qui è un tasto da registrare, non «torna alla pagina di prima».
    const ctrlZ = radice.dataset.filoCtrlZ;
    radice.dataset.filoCtrlZ = 'pagina';
    global.addEventListener('keydown', giu, true);
    global.addEventListener('keyup', su, true);
    if (fuori) global.addEventListener('blur', fuori);
    chiedi(true);
    const rinnovo = setInterval(() => chiedi(true), RINNOVO_MS);
    return () => {
      clearInterval(rinnovo);
      global.removeEventListener('keydown', giu, true);
      global.removeEventListener('keyup', su, true);
      if (fuori) global.removeEventListener('blur', fuori);
      if (ctrlZ === undefined) delete radice.dataset.filoCtrlZ;
      else radice.dataset.filoCtrlZ = ctrlZ;
      chiedi(false);
    };
  }

  global.SN_ASCOLTO_TASTI = { apri, RINNOVO_MS };
})(typeof globalThis !== 'undefined' ? globalThis : self);
