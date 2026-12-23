// Le zone trascinabili della fila delle schede (#3059), lato barra: le rigenera al primo disegno, quando cambia il numero
// delle schede e quando il main lo chiede, e gli manda dove stanno le schede. Non decide niente del clic: lo fa il main,
// in src/main/clicNellaCornice.js.

(function () {
  'use strict';

  const api = window.filoShell;
  const fila = document.querySelector('.tab-row');
  const schede = document.getElementById('tabs');
  if (!api || !fila || !schede) return;

  // Un fotogramma con la fila non trascinabile e poi di nuovo com'era: Chromium ridisegna la mappa intera e la rimanda.
  // Il timer rimette la fila anche se i fotogrammi non arrivano (finestra nascosta): mai una fila che non trascina più.
  let inCorso = false;
  function rigenera() {
    if (inCorso) return;
    inCorso = true;
    fila.style.setProperty('-webkit-app-region', 'no-drag');
    fila.style.setProperty('app-region', 'no-drag');
    let finito = false;
    const fine = () => {
      if (finito) return;
      finito = true;
      fila.style.removeProperty('-webkit-app-region');
      fila.style.removeProperty('app-region');
      inCorso = false;
    };
    requestAnimationFrame(() => requestAnimationFrame(fine));
    setTimeout(fine, 250);
  }

  // Solo la parte visibile di una scheda: con la fila che scorre, quella fuori vista non è sotto il puntatore.
  let mandati = '';
  function manda() {
    const box = schede.getBoundingClientRect();
    const r = [];
    for (const el of schede.children) {
      if (!el.classList || !el.classList.contains('tab') || !el.dataset.id) continue;
      const q = el.getBoundingClientRect();
      const x0 = Math.max(q.left, box.left);
      const x1 = Math.min(q.right, box.right);
      const y0 = Math.max(q.top, box.top);
      const y1 = Math.min(q.bottom, box.bottom);
      if (x1 <= x0 || y1 <= y0) continue;
      r.push({ id: el.dataset.id, x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }
    const firma = JSON.stringify(r);
    if (firma === mandati) return;
    mandati = firma;
    api.rettangoliSchede(r);
  }
  let mandaPronto = false;
  function programmaManda() {
    if (mandaPronto) return;
    mandaPronto = true;
    const via = () => { if (!mandaPronto) return; mandaPronto = false; manda(); };
    requestAnimationFrame(via);
    setTimeout(via, 250);
  }

  let quante = schede.children.length;
  new MutationObserver(() => {
    if (schede.children.length !== quante) { quante = schede.children.length; rigenera(); }
    programmaManda();
  }).observe(schede, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
  try { new ResizeObserver(programmaManda).observe(schede); } catch (_) {}
  schede.addEventListener('scroll', programmaManda, { passive: true });
  window.addEventListener('resize', programmaManda);

  if (typeof api.onRigeneraZone === 'function') api.onRigeneraZone(() => { rigenera(); programmaManda(); });
  rigenera();
  programmaManda();
})();
