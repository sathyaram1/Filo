// Le voci della salute del computer, a parole (#4268): le usa preferences.js, che tiene la forma dei setter e dà qui i
// suoi lettori di numeri e di sì/no.

(function (global) {
  'use strict';

  if (!global.SN_SALUTE && typeof require === 'function') require('./saluteComputer.js');

  const PARTI = [
    ['windows', 'aggiornamenti di Windows', 'propone anche gli aggiornamenti di Windows', ['aggiornamenti di windows', 'aggiorna windows da solo']],
    ['driver', 'driver', 'propone anche i driver più nuovi', ['driver', 'aggiornamento dei driver']],
    ['daTogliere', 'programmi da togliere', 'propone anche di togliere i programmi che arrivano con la pubblicità', ['programmi da togliere', 'programmi indesiderati']],
    ['bios', 'BIOS', 'propone a parte un BIOS più nuovo', ['bios', 'aggiornamento del bios']],
  ];

  function setters({ parsePrefBool, durataDetta, parseItalianNumber, conVirgola }) {
    const interruttore = (campo, nome, aiuto, keys) => ({
      scrive: [`salute.${campo}`],
      costo: 1,
      aiuto: `true | false (${aiuto})`,
      keys: [...keys, `salute.${campo}`],
      build(v) {
        const b = parsePrefBool(v);
        return b === null ? null : { partial: { salute: { [campo]: b } }, label: `${nome} → ${b ? 'attiva' : 'spenta'}` };
      },
    });
    return [
      ...PARTI.map(([k, nome, fa, chiavi]) => ({
        scrive: [`salute.${k}`],
        costo: 1,
        aiuto: `true | false (Su Windows la salute del computer ${fa})`,
        keys: [`salute_${k}`, ...chiavi, `salute.${k}`].map((x) => x.toLowerCase()),
        build(v) {
          const b = parsePrefBool(v);
          return b === null ? null : { partial: { salute: { [k]: b } }, label: `Salute del computer, ${nome} → ${b ? 'sì' : 'no'}` };
        },
      })),
      interruttore('spazio', 'Lettura del disco', 'di notte Filo legge il disco, trova doppioni e cose dimenticate, e dice se lo spazio cala', ['lettura del disco', 'cerca i doppioni da solo', 'spazio sul disco da solo']),
      interruttore('aggiornamenti', 'Avviso sugli aggiornamenti che non riescono', 'Filo dice se un aggiornamento di Windows fallisce da più di una settimana', ['avviso aggiornamenti falliti', 'aggiornamenti che non riescono']),
      interruttore('programmi', 'Avviso sui programmi che partono da soli', 'Filo dice se un programma nuovo parte da solo o se uno tolto è tornato', ['avviso programmi nuovi', 'programmi che tornano da soli']),
      interruttore('password', 'Ricerca dei file con password', 'Filo dice se un file dal nome contiene password; non lo apre', ['ricerca dei file con password', 'file con password in chiaro']),
      interruttore('ricerca', 'Ricerca sulle cartelle che non si spiegano', 'un modello guarda nomi e pesi delle cartelle grosse dei programmi', ['ricerca sul disco', 'ricerca sulle cartelle grosse']),
      {
        scrive: ['salute.spesaMax'],
        costo: 1,
        aiuto: 'dollari 0,05-20 (quanto può spendere al mese la ricerca sulle cartelle grosse)',
        keys: ['spesa della ricerca sul disco', 'tetto della ricerca sul disco', 'salute.spesamax'],
        build(v) {
          const n = parseItalianNumber(v);
          if (!Number.isFinite(n)) return null;
          const [min, max] = global.SN_SALUTE.LIMITI.spesaMax;
          if (n < min || n > max) return { rifiuto: `${conVirgola(n)} $ è fuori dai limiti: da ${conVirgola(min)} a ${conVirgola(max)} $` };
          return { partial: { salute: { spesaMax: n } }, label: `Spesa al mese della ricerca sul disco → ${conVirgola(n)} $` };
        },
      },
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
