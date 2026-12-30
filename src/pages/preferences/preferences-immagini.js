// Preferenze → le immagini create con l'AI (#3497, #3498) e i dati nelle foto (#3489): costo e attesa accanto alle caselle, dal modello di adesso.
(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const S = window.SN_STIMA_COSTO;
  const $ = (id) => document.getElementById(id);
  let attesaSfondo = '';

  async function chiedi(altro) {
    try {
      const r = await chrome.runtime.sendMessage({ type: MSG.STIMA_COSTO_FUNZIONE, action: window.SN_CONST.ACTIONS.IMAGE_GEN, ...altro });
      return r && r.ok ? r.stima : null;
    } catch (_) { return null; }
  }
  const scrivi = (id, testo) => { if ($(id).textContent !== testo) $(id).textContent = testo; };
  const senza = (s) => `(costo al mese —${s && s.breve ? `: ${s.breve}` : ''})`;

  // Si rifà a ogni cambio delle impostazioni (il modello, chi paga), e vince l'ultima chiesta.
  let n = 0;
  async function stima() {
    const mia = ++n;
    const [chat, sfondo, dati] = await Promise.all([chiedi(), chiedi({ sfondo: true }), chiedi({ action: window.SN_CONST.ACTIONS.PHOTO_DATA })]);
    if (mia !== n) return;
    for (const [id, s, attesa] of [['creaImmaginiStima', chat, ''], ['fotoDatiStima', dati, '2-5 secondi']]) {
      const mese = S.alMese(s, S.IMMAGINI_AL_MESE);
      const quando = (s && s.attesa) || attesa;
      scrivi(id, mese ? `(${mese} con una al giorno${quando ? `, ognuna in ${quando}` : ''})` : senza(s));
    }
    const quattro = S.alMese(sfondo, S.SFONDI_AL_MESE * 4);
    const una = S.alMese(sfondo, S.SFONDI_AL_MESE);
    scrivi('sfondoQuattroStima', quattro ? `(${quattro} con ${S.SFONDI_AL_MESE} sfondi, invece di ${una})` : senza(sfondo));
    attesaSfondo = (sfondo && sfondo.attesa) || '';
  }

  window.SN_PREF_IMMAGINI = { stima, attesaSfondo: () => attesaSfondo };
})();
