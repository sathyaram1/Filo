// Le zone trascinabili della fila delle schede (#3059), lato barra: le rigenera al primo disegno, quando cambia il numero
// delle schede e quando il main lo chiede, e gli manda dove si clicca. Non decide niente del clic: lo fa il main,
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

  const nonTrascina = (el) => {
    const cs = getComputedStyle(el);
    return (cs.getPropertyValue('app-region') || cs.getPropertyValue('-webkit-app-region')) === 'no-drag';
  };

  // Le zone sono quelle che il CSS dichiara non trascinabili, così un pulsante nuovo della fila c'è da sé. Delle schede
  // basta la striscia: quelle scorse fuori vista non sono sotto il puntatore.
  let mandati = '';
  function manda() {
    const box = fila.getBoundingClientRect();
    const r = [];
    for (const el of fila.querySelectorAll('*')) {
      if ((el !== schede && schede.contains(el)) || !nonTrascina(el)) continue;
      const q = el.getBoundingClientRect();
      const x0 = Math.max(q.left, box.left);
      const x1 = Math.min(q.right, box.right);
      const y0 = Math.max(q.top, box.top);
      const y1 = Math.min(q.bottom, box.bottom);
      if (x1 <= x0 || y1 <= y0) continue;
      r.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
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
  }).observe(schede, { childList: true });
  // Ogni zona cambia posto solo se cambia la misura di un pezzo della fila, o se la fila va sul bordo dello schermo.
  try {
    const misure = new ResizeObserver(programmaManda);
    for (const el of fila.children) misure.observe(el);
    const scrivi = fila.querySelector('.scrivi');
    if (scrivi) misure.observe(scrivi);
  } catch (_) {}
  new MutationObserver(programmaManda).observe(document.documentElement, { attributes: true, attributeFilter: ['data-schede-al-bordo'] });
  window.addEventListener('resize', programmaManda);

  if (typeof api.onRigeneraZone === 'function') api.onRigeneraZone(() => { rigenera(); programmaManda(); });
  rigenera();
  programmaManda();
})();
