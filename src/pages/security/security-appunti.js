// Pagina Sicurezza, «Cronologia appunti» (#2557): da dove si riempie (settings.cronologiaAppunti) e quanto tiene. La lista
// sta in security.js; i valori e i tetti in constants.js. Prova: tests/appunti-altri-programmi.spec.mjs.

(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const I18n = window.SN_I18N;
  const C = window.SN_CONST;
  const $ = (id) => document.getElementById(id);
  const scelta = $('sec-clip-scelta');

  function avviso(testo, ms) {
    const hint = $('savedHint');
    hint.textContent = I18n.t(testo);
    hint.classList.add('sn-show');
    hint._avviso = window.SN_AVVISI.aTempo(hint, ms,() => hint.classList.remove('sn-show'));
  }

  const mostra = (s) => { scelta.value = C.sceltaAppunti(s && s.cronologiaAppunti); };

  async function salva() {
    const voluta = scelta.value;
    try {
      const r = await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { cronologiaAppunti: voluta } });
      if (r && r.ok === false) throw new Error('rifiutata');
      avviso('options_saved', 1500);
    } catch (_) {
      avviso('toast_save_failed', 4000);
      mostra(await window.SN_STORAGE.getSettings());
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    $('sec-clip-desc').textContent = I18n.t('security_clipboard_desc')
      .replace('%d', String(C.CLIPBOARD_HISTORY_MAX)).replace('%t', window.SN_NUMERI.byte(C.CLIPBOARD_HISTORY_MAX_BYTE))
      .replace('%m', window.SN_NUMERI.byte(C.CLIPBOARD_VOCE_MAX_BYTE));
    $('sec-clip-scelta-label').textContent = I18n.t('security_clipboard_scelta');
    for (const v of Object.values(C.APPUNTI_DA)) scelta.append(new Option(I18n.t(`security_clipboard_scelta_${v}`), v));
    scelta.addEventListener('change', salva);
    chrome.runtime.onMessage.addListener((msg) => { if (msg && msg.type === MSG.SETTINGS_UPDATED && msg.settings) mostra(msg.settings); });
    try { mostra(await window.SN_STORAGE.getSettings()); } catch (_) {}
  });
})();
