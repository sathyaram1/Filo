// Le letture dei dati riservati che servono al processo principale. Una definizione sola: la usa il thread
// (pavimentoIsolato.js) e, se il thread non risponde, il processo principale. Prove: tests/unit/pavimentoIsolato.test.mjs.

'use strict';

require('../../shared/guardianoStatico.js');
require('../../shared/urlExfil.js');
require('../../shared/riservatiNelTesto.js');
require('../../shared/pavimento.js');
const Correttore = require('./correttoreRiservati');

const P = () => globalThis.SN_PAVIMENTO;
const G = () => globalThis.SN_GUARDIANO_STATICO;

const LETTURE = {
  // Il testo oscurato, o null se resta com'è: così un testo lungo non torna indietro per niente.
  oscura: (testi) => testi.map((s) => { const x = P().oscuraRicordata(s); return x === s ? null : x; }),
  tratti: (testo) => P().tratti(testo),
  valori: (testo) => P().trova(testo).map((x) => (x && typeof x === 'object' ? x.valore : x)),
  uscita: (testo) => G().segretiInUscita(testo).map(({ valore, regola }) => ({ valore, regola })),
  // La bozza della home (bozzaChat.js): basta il nome di un segreto, anche senza il valore.
  bozza: (testo) => {
    if (P().nominaUnSegreto(testo)) return true;
    const trovati = G().segretiInUscita(testo);
    return trovati.length > 0 || trovati.saturo === true;
  },
  correttore: ({ payload, note }) => Correttore.richiestaSenzaRiservati(payload, { lessico: note ? Correttore.lessicoDi(note) : null }),
  correttoreTesti: (testi) => testi.map((t) => Correttore.oscura(t)),
};

const leggi = (lettura, dati) => LETTURE[lettura](dati);

module.exports = { leggi };
