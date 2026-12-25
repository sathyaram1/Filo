// Cosa i ricordi (ricordiFilo.js) prendono dal resto dell'app: il modello che indicizza, i messaggi fuori dalla finestra
// della chat, e i vettori mancanti all'avvio. Niente regole qui: quelle stanno in ricordiFilo.js.

'use strict';

const RicordiFilo = require('./ricordiFilo');
const ContestoFilo = require('./contestoFilo');
const { getEffectiveSettings } = require('./impostazioniEffettive');

const ALL_AVVIO_MS = 10_000;

// `tentativo(settings)`: il modello d'indicizzazione in uso, come per la Cronologia (archivioChat.js).
function collega({ vettori, quantizza, coseno, tentativo }) {
  RicordiFilo.collega({
    vettori, quantizza, coseno,
    // Senza il classificatore della corsia nessun ricordo entra da sé (#3271): i vettori non servirebbero a niente.
    modello: async () => {
      const s = await getEffectiveSettings();
      const massimo = globalThis.SN_FILO_CONTESTO.massimoRicordi(s.ricordi && s.ricordi.massimo);
      if (!massimo || !require('./corsiaVeloce').accesa(s)) return '';
      const a = tentativo(s);
      return a ? a.model : '';
    },
    vecchi: async () => {
      const s = await getEffectiveSettings();
      return ContestoFilo.vecchiDelFilo(globalThis.SN_FILO_CONTESTO.tetti(s.contestoFilo, require('./defaultsStore').get().contestoFilo));
    },
  });
  if (process.env.NODE_ENV !== 'test') RicordiFilo.programma(ALL_AVVIO_MS);
  else if (process.env.FILO_VETTORI_ALL_AVVIO === '1') RicordiFilo.programma(0);
}

module.exports = { collega };
