// I nomi dei permessi di un sito e la riga «Microfono: consentito», uguali nel tasto destro della scheda, nella pagina
// Sicurezza e in chat (#2092.1): logica pura, l'unico posto dove si scrivono. Regole: tests/unit/nomiPermessi.test.mjs.

(function (global) {
  'use strict';

  // Le parti come le scrive src/main/services/permessiPagine.js: icona del segno sulla linguetta, nome, genere e numero
  // per accordare «consentito» e «negato». Il nome di `scaricamenti` è la domanda della striscia («più file senza un tuo clic»).
  const PARTI = Object.freeze({
    schermo: { icona: 'windowFrame', nome: 'Schermo', g: 'ms' },
    video: { icona: 'camera', nome: 'Fotocamera', g: 'fs' },
    audio: { icona: 'mic', nome: 'Microfono', g: 'ms' },
    posizione: { icona: 'location', nome: 'Posizione', g: 'fs' },
    notifiche: { icona: 'bell', nome: 'Notifiche', g: 'fp' },
    appunti: { icona: 'clipboard', nome: 'Appunti', g: 'mp' },
    schermi: { icona: 'windowFrame', nome: 'Schermi', g: 'mp' },
    presenza: { icona: 'user', nome: 'Presenza al computer', g: 'fs' },
    strumenti: { icona: 'readAloud', nome: 'Strumenti musicali', g: 'mp' },
    rete: { icona: 'wifi', nome: 'Rete locale', g: 'fs' },
    file: { icona: 'pencil', nome: 'Modifica dei file', g: 'fs' },
    scaricamenti: { icona: 'download', nome: 'Più file senza un tuo clic', g: 'mp' },
  });
  const FINE = { ms: 'o', fs: 'a', mp: 'i', fp: 'e' };

  // Il nome, o null per una parte che Filo non conosce.
  function nome(parte) {
    const p = PARTI[parte];
    return p ? p.nome : null;
  }

  // «consentito», «negate»…; una parte sconosciuta si dice al maschile singolare.
  function esito(parte, si) {
    const p = PARTI[parte];
    return (si ? 'consentit' : 'negat') + FINE[(p && p.g) || 'ms'];
  }

  // «Microfono: consentito»; una parte sconosciuta col suo codice, così una scelta ricordata non sparisce dall'elenco.
  function etichetta(scelta) {
    const parte = scelta && scelta.parte;
    return `${nome(parte) || String(parte || '')}: ${esito(parte, !!(scelta && scelta.si === true))}`;
  }

  const api = Object.freeze({ PARTI, nome, esito, etichetta });
  global.SN_NOMI_PERMESSI = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
