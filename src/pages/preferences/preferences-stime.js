// Preferenze: il costo al mese scritto accanto a «Preparati mentre scrivo», col modello di adesso e da chi paga.
// I conti stanno in src/shared/stimaCosto.js; le immagini in preferences-immagini.js. Prova: tests/chat-non-aspetta.spec.mjs.
(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const S = window.SN_STIMA_COSTO;

  // Si rifà a ogni cambio delle impostazioni, e vince l'ultima chiesta.
  let chiesta = 0;
  async function aggiorna() {
    const n = ++chiesta;
    let s = null;
    try {
      const r = await chrome.runtime.sendMessage({ type: MSG.STIMA_COSTO_FUNZIONE, action: window.SN_CONST.ACTIONS.FILO_CHAT_CORSIA });
      s = r && r.ok ? r.stima : null;
    } catch (_) {}
    if (n !== chiesta) return;
    const accesa = S.corsiaAlMese(s, { bozza: true });
    const costo = accesa ? `${accesa}, ${S.corsiaAlMese(s, { bozza: false }).replace(' al mese', '')} da spenta`
      : `costo al mese —${s && s.breve ? `: ${s.breve}` : ''}`;
    const testo = `(${costo}; risposte circa 0,3 s prima)`;
    const el = document.getElementById('corsiaBozzaStima');
    if (el.textContent !== testo) el.textContent = testo;
  }

  window.SN_PREF_STIME = { aggiorna };
})();
