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
    const vista = el.ownerDocument.defaultView || global;
    el.style.left = `${Math.max(margine, Math.min(x, vista.innerWidth - w - margine)) / z}px`;
    el.style.top = `${Math.max(margine, Math.min(y, vista.innerHeight - h - margine)) / z}px`;
  }

  // Per ciò che ricalca una cosa già sullo schermo (una cornice, un velo, una tela): dentro `el`, già nella pagina, un px
  // torna un punto della finestra. Un riquadro da leggere no: con `posa` resta ingrandito come il resto.
  function annulla(el) {
    const z = zoom(el) / (Number(el.style.zoom) || 1);
    if (Math.abs(z - 1) < 0.001) el.style.removeProperty('zoom');
    else el.style.setProperty('zoom', String(1 / z), 'important');
  }

  global.SN_PUNTI_FINESTRA = { zoom, misura, posa, annulla };
})(typeof globalThis !== 'undefined' ? globalThis : self);
