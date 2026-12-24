// L'ultimo clic e l'ultimo tasto veri dati al documento prima che i content script partano (pagina che ancora carica,
// riquadro montato al primo gesto): la proposta dell'email (src/content/propostaEmail.js) li legge all'avvio (#1819).

const CHIAVE = Symbol.for('filo:proposta-email-gesto-di-avvio');

function attivo() {
  let a = document.activeElement;
  while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
  return a;
}

function percorso(e) {
  try { return e.composedPath(); } catch (_) { return []; }
}

module.exports = function ascoltaIGesti() {
  if (!/^https?:$/.test(location.protocol)) return;
  const visti = { pointerdown: null, keydown: null };
  const prendi = (e) => {
    if (e.isTrusted) visti[e.type] = { t: performance.now(), p: percorso(e), x: e.clientX, y: e.clientY };
  };
  // Il clic non vale più se la pagina toglie il fuoco al campo: ridandoglielo sceglierebbe lei il momento. Quando è la
  // pagina intera a perderlo, il campo resta il nodo attivo.
  const lascia = (e) => {
    const g = visti.pointerdown;
    const n = percorso(e)[0];
    if (g && g.p.includes(n) && attivo() !== n) visti.pointerdown = null;
  };
  const su = { capture: true, passive: true };
  const ascolti = [['pointerdown', prendi], ['keydown', prendi], ['focusout', lascia]];
  for (const [tipo, f] of ascolti) window.addEventListener(tipo, f, su);
  globalThis[CHIAVE] = {
    visti,
    smetti: () => { for (const [tipo, f] of ascolti) window.removeEventListener(tipo, f, su); },
  };
};
