// Le voci dell'autonomia, a parole: il livello e l'avviso che ne consiglia un altro. Le usa preferences.js, che tiene il
// livello in fondo a tutte: i sinonimi corti («auto») trovino prima le altre voci.

(function (global) {
  'use strict';

  const { parsePrefBool } = global.SN_PREFERENZE_COMUNI;

  const VOCI_CONSIGLIO = [
    // #811 — l'avviso che consiglia un livello: «Non dirmelo più» lo spegne, e da qui si riaccende. Non tocca il livello.
    {
      scrive: ['consiglioAutonomia.attivo'],
      aiuto: 'true | false (l\'avviso nella home che, a chi conferma quasi tutto in pochi istanti, consiglia una volta un livello di autonomia; non cambia il livello)',
      keys: ['consiglio_autonomia', 'consiglio sul livello di autonomia', 'consiglio autonomia', 'consiglio del livello',
        'avviso sul livello di autonomia', 'avviso autonomia'],
      costo: 1,
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { consiglioAutonomia: { attivo: b } }, label: `Consiglio sul livello di autonomia → ${b ? 'attivo' : 'spento'}` };
      },
    },
  ];

  const VOCI = [
    // Il livello di autonomia è il primo freno: alzarlo è costo 4, abbassarlo 1 (#1312), con la regola di Preferenze.
    // Senza le impostazioni attuali ogni cambio vale alzarlo, e yolo non si sceglie finché manca il guardiano.
    // Sta in fondo perché i sinonimi corti («auto») trovino prima le voci di sopra.
    {
      scrive: ['autonomia.livello'],
      aiuto: () => {
        const A = global.SN_AUTONOMIA;
        const nomi = A ? A.livelliSelezionabili().map((l) => `"${l.nome.toLowerCase()}"`).join(' | ') : '"conservativo" | "normale" | "automatico"';
        return `${nomi} (quanto Filo fa da solo; abbassarlo vale subito, alzarlo vuole che l'utente scriva «conferma»; leggere pagine e ricordare non chiedono mai, a nessun livello: le controlla un secondo modello)`;
      },
      keys: ['autonomia', 'livello di autonomia', 'livello autonomia', 'livello_autonomia', 'quanto fa da solo', 'autonomia di filo'],
      costo: 2,
      allenta: (r, at) => !at || global.SN_AUTONOMIA.richiestaCambioLivello((at.autonomia || {}).livello, r.partial.autonomia.livello) !== 'si',
      dove: 'Il livello di autonomia si cambia anche in Preferenze, sotto «Autonomia di Filo».',
      risk: 'Cambia quante cose Filo fa da solo senza chiederti prima.',
      build(v) {
        const A = global.SN_AUTONOMIA;
        if (!A) return null;
        const s = String(v == null ? '' : v).trim().toLowerCase();
        const lv = A.LIVELLI.find((l) => l.id === s || l.nome.toLowerCase() === s);
        if (!lv) return null;
        if (!A.selezionabile(lv.id)) {
          return { rifiuto: `${lv.nome} non si può ancora scegliere`, perModello: `I livelli che l'utente può scegliere sono ${A.livelliSelezionabili().map((l) => l.nome).join(', ')}.` };
        }
        // `fatto`: la riga della chat dopo il cambio dice cosa vuol dire il livello e dove si ricambia (#1591).
        return {
          partial: { autonomia: { livello: lv.id } },
          label: `Autonomia di Filo → ${lv.nome}`,
          fatto: `Autonomia: ${lv.nome}. ${lv.frase} Si cambia anche in Preferenze.`,
        };
      },
    },
  ];

  global.SN_PREFERENZE_AUTONOMIA = { VOCI_CONSIGLIO, VOCI };
})(typeof globalThis !== 'undefined' ? globalThis : self);
