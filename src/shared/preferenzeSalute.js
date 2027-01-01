// Le voci della salute del computer, a parole (#4268): le usa preferences.js, che tiene la forma dei setter e dà qui i
// suoi lettori di numeri e di sì/no.

(function (global) {
  'use strict';

  if (!global.SN_SALUTE && typeof require === 'function') require('./saluteComputer.js');

  function setters({ parsePrefBool, parseItalianNumber }) {
    return [
      {
        scrive: ['salute.acceso'],
        costo: 1,
        aiuto: 'true | false (Filo guarda ogni tanto il computer da solo e propone di sistemarlo se serve)',
        keys: ['salute_computer', 'salute del computer', 'controllo del computer', 'guarda il computer da solo', 'salute.acceso'],
        build(v) {
          const b = parsePrefBool(v);
          return b === null ? null : { partial: { salute: { acceso: b } }, label: `Salute del computer → ${b ? 'attiva' : 'spenta'}` };
        },
      },
      {
        scrive: ['salute.ogniGiorni'],
        costo: 1,
        aiuto: 'giorni 1-90 (ogni quanto Filo riguarda il computer, mentre non lo usi)',
        keys: ['salute_ogni_giorni', 'ogni quanto guarda il computer', 'giorni fra i controlli del computer', 'salute.ognigiorni'],
        build(v) {
          // «ogni settimana» è una sola.
          const n = durataDetta(String(v == null ? '' : v).replace(/^\s*ogni\s+/i, '').replace(/^(?=settimana|mese|giorno)/i, '1 '), 'g');
          if (n == null || n.rifiuto) return n;
          const [min, max] = global.SN_SALUTE.LIMITI.ogniGiorni;
          if (n < min || n > max) return { rifiuto: `${Math.round(n)} giorni è fuori dai limiti: da ${min} a ${max} giorni` };
          return { partial: { salute: { ogniGiorni: Math.round(n) } }, label: `Salute del computer, ogni quanto guarda → ${Math.round(n)} giorni` };
        },
      },
    ];
  }

  global.SN_PREFERENZE_SALUTE = { setters };
})(typeof globalThis !== 'undefined' ? globalThis : self);
