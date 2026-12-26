// Preferenze: il costo al mese scritto accanto alle opzioni che usano un modello, col modello di adesso e da chi paga.
// I conti stanno in src/shared/stimaCosto.js. Prove: tests/immagini-coi-crediti.spec.mjs, tests/chat-non-aspetta.spec.mjs.
(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const S = window.SN_STIMA_COSTO;
  const A = window.SN_CONST.ACTIONS;

  const chieste = {};
  // Si rifà a ogni cambio delle impostazioni, e vince l'ultima chiesta.
  async function accanto(id, action, testoDi) {
    const n = chieste[id] = (chieste[id] || 0) + 1;
    let s = null;
    try {
      const r = await chrome.runtime.sendMessage({ type: MSG.STIMA_COSTO_FUNZIONE, action });
      s = r && r.ok ? r.stima : null;
    } catch (_) {}
    if (n !== chieste[id]) return;
    const el = document.getElementById(id);
    const testo = testoDi(s, `costo al mese —${s && s.breve ? `: ${s.breve}` : ''}`);
    if (el.textContent !== testo) el.textContent = testo;
  }

  function aggiorna() {
    accanto('creaImmaginiStima', A.IMAGE_GEN, (s, ignoto) => {
      const mese = S.alMese(s, S.IMMAGINI_AL_MESE);
      return mese ? `(${mese} con una al giorno${s.attesa ? `, ognuna in ${s.attesa}` : ''})` : `(${ignoto})`;
    });
    accanto('corsiaBozzaStima', A.FILO_CHAT_CORSIA, (s, ignoto) => {
      const accesa = S.corsiaAlMese(s, { bozza: true });
      const costo = accesa ? `${accesa}, ${S.corsiaAlMese(s, { bozza: false }).replace(' al mese', '')} da spenta` : ignoto;
      return `(${costo}; risposte circa 0,3 s prima)`;
    });
  }

  window.SN_PREF_STIME = { aggiorna };
})();
