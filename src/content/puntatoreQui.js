// Il puntatore è su questo documento, e dove (#2556): una regola sola per la pagina, per un riquadro che dorme (lo avvia
// il preload, prima degli altri script di Filo) e per lo stesso riquadro svegliato (#2556.1).
// Conta solo il mouse vero: chi fingesse un movimento si prenderebbe l'azione, e con «Incolla» gli appunti.

(function (global) {
  'use strict';

  if (global.SN_PUNTATORE_QUI) return;
  const qui = { dentro: false, x: 0, y: 0, segui };
  let dillo = null;

  function passa(e) {
    if (!e.isTrusted) return;
    qui.x = e.clientX;
    qui.y = e.clientY;
    // Entrato in un riquadro incorporato il puntatore è suo: lo dice lui.
    const dentro = !/^i?frame$/i.test((e.target && e.target.tagName) || '');
    if (qui.dentro === dentro) return;
    qui.dentro = dentro;
    if (dentro) dillo(true);
  }
  function esce(e) {
    if (!e.isTrusted || e.relatedTarget || !qui.dentro) return;
    qui.dentro = false;
    dillo(false);
  }

  // `di(dentro)`: a chi dirlo. Chi arriva dopo prende il posto di chi lo diceva, senza un secondo ascolto.
  function segui(di) {
    const primo = !dillo;
    dillo = di;
    if (!primo) return;
    for (const t of ['mousemove', 'mouseover']) global.addEventListener(t, passa, { capture: true, passive: true });
    global.addEventListener('mouseout', esce, { capture: true, passive: true });
  }

  global.SN_PUNTATORE_QUI = qui;
})(typeof globalThis !== 'undefined' ? globalThis : self);
