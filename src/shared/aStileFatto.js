// Guarda una pagina solo quando Chromium ha già calcolato il suo stile, al fotogramma dopo. Chiederlo prima lo fa calcolare
// al mondo isolato di Filo, che non segue la CSP della pagina: gli sfondi che lei vieta verrebbero scaricati (#3423.1).
// Regole: patterns/un-clic-vero-dato-a-una-pagina-e-un-gesto-regalato.md; prova: tests/sfondo-senza-richieste.spec.mjs.

(function (global) {
  'use strict';

  // Un osservatore per documento, nato prima possibile: rispondono in ordine di nascita, e dopo uno della pagina lo stile
  // può essere di nuovo da fare.
  const perDocumento = new WeakMap();

  function nuovo(w) {
    const coda = new Set();
    let chiesto = false;
    const osservatore = new w.ResizeObserver(() => {
      osservatore.disconnect();
      const pronte = [...coda];
      coda.clear();
      for (const f of pronte) try { f(); } catch (_) {}
    });
    // Osservare da dentro una risposta darebbe alla pagina un errore di giro a vuoto: si passa sempre dal fotogramma.
    const osserva = () => {
      chiesto = false;
      if (!coda.size) return;
      osservatore.disconnect();
      if (w.document.documentElement) osservatore.observe(w.document.documentElement);
      chiedi();
    };
    const chiedi = () => {
      if (chiesto) return;
      chiesto = true;
      w.requestAnimationFrame(osserva);
    };
    return (f) => { coda.add(f); chiedi(); };
  }

  function aStileFatto(w, f) {
    const d = w.document;
    if (!perDocumento.has(d)) perDocumento.set(d, nuovo(w));
    perDocumento.get(d)(f);
  }

  // Per chi non può aspettare il fotogramma (una scheda dietro non ne ha) o cambia la pagina, che da dentro un osservatore
  // le darebbe un errore: lo stile si fa calcolare dal mondo della pagina, dove la sua CSP vale. Solo questo documento.
  const CALCOLA = 'void document.documentElement?.getBoundingClientRect()';
  let nellaPagina = null;
  aStileFatto.mondoDellaPagina = (esegui) => { nellaPagina = esegui; };
  aStileFatto.subito = (f) => {
    let fatto = false;
    const una = () => { if (!fatto) { fatto = true; f(); } };
    const alFotogramma = () => { if (!fatto) aStileFatto(window, una); };
    // Le pagine di Filo non hanno un mondo a parte.
    if (!nellaPagina) { una(); return; }
    nellaPagina(CALCOLA).then(una, alFotogramma);
    // Un riquadro senza script non risponde mai.
    setTimeout(alFotogramma, 300);
  };

  global.SN_A_STILE_FATTO = aStileFatto;
})(typeof globalThis !== 'undefined' ? globalThis : self);
