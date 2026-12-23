// La home si vede prima che i suoi script siano pronti: quello che l'utente scrive e manda in quel momento si tiene, e
// parte appena dashboard.js ascolta. Senza, un Invio premuto subito metterebbe un a capo e la richiesta andrebbe persa.
// Prova: tests/unit/homeInvioPresto.test.mjs.

(function (documento) {
  'use strict';

  let mandato = false;
  const tieni = (e) => { e.preventDefault(); e.stopImmediatePropagation(); mandato = true; };
  const tasto = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target && e.target.id === 'input') tieni(e);
  };
  documento.addEventListener('keydown', tasto, true);
  documento.addEventListener('submit', tieni, true);
  documento.addEventListener('DOMContentLoaded', () => {
    documento.removeEventListener('keydown', tasto, true);
    documento.removeEventListener('submit', tieni, true);
    const campo = documento.getElementById('input');
    if (!campo || !campo.value) return;
    campo.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    if (mandato) campo.form.requestSubmit();
  }, { once: true });
})(document);
