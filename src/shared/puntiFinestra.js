// Un riquadro della pagina messo in un punto della finestra. Col testo ingrandito (zoom su <html>, pageBootstrap.js)
// un clic e getBoundingClientRect danno punti della finestra, i px dello stile e offsetWidth valgono `zoom` volte tanto.
(function (global) {
  'use strict';

  const zoom = (el) => Number(el && el.currentCSSZoom) || 1;

  // Quanto è grande il riquadro nella finestra.
  function misura(el) {
    const z = zoom(el);
    return { w: el.offsetWidth * z, h: el.offsetHeight * z };
  }

  // In (x, y), o quanto basta più in là perché stia intero nella finestra, a `margine` punti dal bordo.
  function posa(el, x, y, margine = 4) {
    const z = zoom(el);
    const { w, h } = misura(el);
    el.style.left = `${Math.max(margine, Math.min(x, global.innerWidth - w - margine)) / z}px`;
    el.style.top = `${Math.max(margine, Math.min(y, global.innerHeight - h - margine)) / z}px`;
  }

  global.SN_PUNTI_FINESTRA = { zoom, misura, posa };
})(typeof globalThis !== 'undefined' ? globalThis : self);
