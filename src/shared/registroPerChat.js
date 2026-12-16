// Chi serve un modello e quanto ragiona, in parole, per la chat (#1602): le righe del registro e la risposta dopo un
// cambio di modello. PURA: le regole le chiede a SN_POLITICA_MODELLI; se un modello parte adesso lo dice il main
// (costoModelli.nonPartonoSubito), non questo file. Prove: tests/unit/registroPerChat.test.mjs.

(function (global) {
  'use strict';

  // Il produttore quando la politica lo compra solo da lui; gli host indipendenti per i pesi aperti; altrimenti lo
  // serve solo il produttore, che la politica esclude salvo con la chiave propria e l'interruttore degli esclusi.
  function fornitore(entry, settings = {}) {
    const P = global.SN_POLITICA_MODELLI;
    const e = entry || {};
    const model = String(e.model || '');
    const rule = P && P.producerOnlyRule ? P.producerOnlyRule(model) : null;
    if (rule) return `${rule.nome}, il produttore`;
    const stretto = P && Array.isArray(P.NARROW_MODEL_PRODUCERS)
      ? P.NARROW_MODEL_PRODUCERS.find((r) => model.toLowerCase().startsWith(r.prefix)) : null;
    if (stretto) return `${stretto.nome}, il produttore`;
    if (!P || !P.isOpenWeightsEntry || P.isOpenWeightsEntry(e)) return 'host indipendenti ammessi da Filo';
    return settings && settings.ownKeyAllProviders === true
      ? 'il suo produttore, un fornitore che Filo esclude e che hai ammesso con la tua chiave'
      : 'solo il suo produttore, che Filo esclude';
  }

  const RAGIONAMENTO = { off: 'spento', low: 'basso', medium: 'medio', high: 'alto' };
  function ragionamento(entry) {
    const C = global.SN_CONST;
    return RAGIONAMENTO[C && C.normalizeReasoning ? C.normalizeReasoning(entry && entry.reasoning) : ''] || 'come lo regola il modello';
  }

  global.SN_REGISTRO_PER_CHAT = { fornitore, ragionamento };
})(typeof globalThis !== 'undefined' ? globalThis : self);
