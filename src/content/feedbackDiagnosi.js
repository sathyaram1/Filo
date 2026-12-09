// La riga ripiegata del riquadro del feedback che dice cosa parte da sé: versione di Filo ed errori recenti (#2117).
// Mostra soltanto: cosa parte lo compone il main all'invio (services/diagnosiFeedback.js), mai questa pagina.

(function (global) {
  'use strict';

  const { MSG } = global.SN_MSG;

  function etichetta(errori) {
    const n = Number(errori) || 0;
    if (n <= 0) return 'Parte anche la versione di Filo';
    return `Partono anche la versione di Filo e ${n === 1 ? 'un errore recente' : `${n} errori recenti`}`;
  }

  // `el`: il <details> del riquadro, già al suo posto con la frase generica (la riga non arriva dopo a spostare il
  // resto); il conto la precisa. Aprendolo si rilegge: gli errori nati nel frattempo partono anche loro.
  // → la funzione che lo stacca alla chiusura del riquadro.
  function monta(el) {
    const sommario = el.querySelector('summary');
    const testoEl = el.querySelector('.sn-fb-diagnosi-testo');
    let vivo = true;
    const chiedi = async () => {
      let r = null;
      try { r = await chrome.runtime.sendMessage({ type: MSG.FEEDBACK_DIAGNOSI }); } catch (_) {}
      if (!vivo || !r || !r.ok) return;
      sommario.textContent = etichetta(r.errori);
      testoEl.textContent = r.testo
        || `${r.versioni || ''}\nIl testo degli errori parte cifrato: dentro questa pagina non lo mostro, lo leggerebbe anche il sito.`;
      el.hidden = false;
    };
    const suApertura = () => { if (el.open) chiedi(); };
    el.addEventListener('toggle', suApertura);
    chiedi();
    return () => { vivo = false; el.removeEventListener('toggle', suApertura); };
  }

  global.SN_FB_DIAGNOSI = { monta, etichetta };
})(typeof globalThis !== 'undefined' ? globalThis : self);
