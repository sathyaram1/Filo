// I numeri che l'owner scrive in config/models (tetti del contesto e delle risposte, soglie della corsia veloce e del
// consiglio sull'autonomia): puliti nei limiti, e i valori di serie. Le regole dei limiti stanno nei moduli condivisi.

'use strict';

// La soglia di partenza del modello che la corsia usa coi predefiniti: è quella che vale col campo vuoto.
function corsiaDiSerie(eff) {
  const CV = globalThis.SN_CORSIA_VELOCE;
  const C = globalThis.SN_CONST;
  if (!CV || !C) return {};
  return { soglia: CV.sogliaDiPartenzaDelRef((eff.models || {})[C.ACTIONS.FILO_CHAT_CORSIA], eff.modelRegistry) };
}
// Solo un numero dentro i limiti: un valore assente vuol dire «quello di partenza del modello».
function sogliaCorsia(o) {
  const CV = globalThis.SN_CORSIA_VELOCE;
  const soglia = CV ? CV.sogliaIn(o && o.soglia) : null;
  return soglia != null ? { soglia } : {};
}

// Solo numeri dentro i limiti: un valore assente vuol dire «quello del codice».
function tettiContesto(o) {
  const FC = globalThis.SN_FILO_CONTESTO;
  const out = {};
  for (const k of FC ? FC.NUMERI_DEI_TETTI : []) {
    const v = FC.numeroDelTetto(k, o && o[k]);
    if (v != null) out[k] = v;
  }
  const cache = FC ? FC.durataIn(o && o.cache) : null;
  if (cache) out.cache = cache;
  return out;
}
function soglieConsiglio(o) {
  if (!globalThis.SN_CONSIGLIO_AUTONOMIA) require('../../shared/consiglioAutonomia.js');
  return globalThis.SN_CONSIGLIO_AUTONOMIA.pulisci(o);
}
function contestoDiSerie() {
  const FC = globalThis.SN_FILO_CONTESTO;
  return FC ? { ...FC.TETTI_DI_SERIE } : {};
}

// Solo le famiglie note, coi numeri nei limiti: un valore assente vuol dire «quello del codice».
function tettiRisposte(o) {
  const LR = globalThis.SN_LUNGHEZZA_RISPOSTE;
  if (!LR) return {};
  const pulito = LR.pulisci(o);
  return Object.fromEntries(Object.entries(pulito).filter(([, v]) => v != null));
}
function risposteDiSerie() {
  const LR = globalThis.SN_LUNGHEZZA_RISPOSTE;
  return LR ? { ...LR.DI_SERIE } : {};
}

module.exports = { corsiaDiSerie, sogliaCorsia, tettiContesto, soglieConsiglio, contestoDiSerie, tettiRisposte, risposteDiSerie };
