// La nota accanto a una voce col ragionamento spento su un modello che non lo lascia spegnere (#3445), per Gestione e
// Opzioni. L'elenco dei modelli lo tiene il main (risposta di STIMA_COSTO_MODELLI), mai scritto a mano qui.
// Prove: tests/ragiona-sempre.spec.mjs.

(function (global) {
  'use strict';

  const FRASE = 'questo modello ragiona sempre: usa lo sforzo minimo';
  const PAROLA = 'ragiona sempre';
  const SPIEGAZIONE = 'Questo modello non lascia spegnere il ragionamento e ha rifiutato la richiesta con il ragionamento spento. '
    + 'Filo gliela rimanda con lo sforzo più basso che accetta: la risposta arriva, con un po\' di ragionamento in più.';

  function vale(model, reasoning, elenco) {
    const m = String(model || '').trim();
    return reasoning === 'off' && !!m && Array.isArray(elenco) && elenco.includes(m);
  }

  // `el`: il contenitore della nota nella riga; si svuota quando la nota non vale.
  function aggiorna(el, model, reasoning, elenco) {
    if (!el) return;
    const si = vale(model, reasoning, elenco);
    el.hidden = !si;
    if (!si) { el.textContent = ''; return; }
    if (el.dataset.modello === String(model).trim() && el.firstChild) return;
    el.dataset.modello = String(model).trim();
    el.textContent = '';
    const S = global.SN_SPIEGAZIONI;
    if (S && typeof S.testoCon === 'function') el.appendChild(S.testoCon(el.ownerDocument, FRASE, { parola: PAROLA, testo: SPIEGAZIONE }));
    else el.textContent = FRASE;
  }

  global.SN_RAGIONA_SEMPRE = { vale, aggiorna, FRASE, PAROLA, SPIEGAZIONE };
})(typeof globalThis !== 'undefined' ? globalThis : self);
