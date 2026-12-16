// Un documento riscritto da capo dice al main se ha adesso un menu o un riquadro di Filo aperto: fuori dallo schermo
// intero il main prende il suo Esc solo allora (#1715.2, src/main/escAiPezziDiFilo.js). Prima della riscrittura tace.
// Prove: tests/unit/pezziAperti.test.mjs e tests/esc-sito-che-si-tiene-il-tasto.spec.mjs.

// Marcati anche loro, ma un Esc non li chiude.
const NON_PEZZI = new Set(['STYLE', 'LINK', 'SCRIPT', 'META']);
// La chiusura di un pezzo non si annuncia: finché ne resta uno si ricontrolla a questo passo. Un Esc dato in mezzo fa solo
// il giro dal main, e alla pagina arriva lo stesso, coi suoi tasti.
const RICONTROLLO_MS = 250;

const pezzo = (el) => !!el && !NON_PEZZI.has(String(el.tagName || '').toUpperCase());

module.exports = function pezziAperti(manda, ui = () => globalThis.SN_FILO_UI) {
  let riscritto = false;
  let detto = false;
  let timer = null;
  const seguiti = new WeakSet();

  function aperti() {
    try {
      const UI = ui();
      return !!UI && typeof UI.aperti === 'function' && UI.aperti().some(pezzo);
    } catch (_) { return false; }
  }

  // `appenaNato`: un pezzo marcato adesso non è ancora attaccato al documento, ma lo sarà nello stesso giro.
  function ricontrolla(appenaNato = false) {
    if (!riscritto) return;
    const si = appenaNato || aperti();
    if (si !== detto) { detto = si; try { manda(si); } catch (_) {} }
    if (timer) { clearTimeout(timer); timer = null; }
    if (si) timer = setTimeout(() => { timer = null; ricontrolla(); }, RICONTROLLO_MS);
  }

  // I moduli di Filo nei riquadri arrivano al primo uso: si aggancia quando ci sono, una volta.
  function segui() {
    try {
      const UI = ui();
      if (!UI || typeof UI.onMark !== 'function' || seguiti.has(UI)) return;
      seguiti.add(UI);
      UI.onMark((el) => { if (pezzo(el)) ricontrolla(true); });
    } catch (_) {}
  }

  return {
    riscritto() { riscritto = true; segui(); ricontrolla(); },
    segui,
    ricontrolla: () => ricontrolla(),
  };
};
