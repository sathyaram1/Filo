// Cosa, in una conversazione con Filo, ha scritto l'utente: su queste parole la porta delle uscite lascia passare un
// dato (#810, #530, #868.6). Una regola sola per il main e per la home. PURO. Prove: tests/unit/paroleDellUtente.test.mjs.

(function (global) {
  'use strict';

  // Ha il ruolo dell'utente ma non è sua: un suggerimento scritto da un modello, un messaggio interno (può ripetere parole
  // del modello, come «Riprova» sotto un disegno), la riga di un'altra app, l'Aiuto sopra un sito, una scheda osservata,
  // il messaggio di una pagina nella chat (#2385).
  function scritta(m) {
    return !!m && m.role === 'user' && !m.daModello && !m.interno && !m.riga && m.daPagina !== true && m.dallaPagina !== true
      && !(typeof m.osservata === 'string' && m.osservata);
  }
  const testo = (m) => String(m.text == null ? '' : m.text);
  const testi = (messaggi) => (Array.isArray(messaggi) ? messaggi : []).filter(scritta).map(testo);

  // Le parole di un turno. `davanti`: i messaggi che il modello ha davanti; `scheda`: quelli della sola conversazione.
  // → { parole: da ogni conversazione davanti; richiesta: dal compito, cioè da questa; domanda: quelle di adesso }.
  // Un turno interno che riprende rifà l'ultima richiesta della scheda; quello scritto da un modello non ne ha una.
  function delTurno({ davanti = [], scheda = [], messaggio = '', interno = false, daModello = false } = {}) {
    const adesso = interno || daModello ? [] : [String(messaggio == null ? '' : messaggio)];
    const suoi = testi(scheda);
    return {
      parole: [...testi(davanti), ...adesso].join('\n'),
      richiesta: [...suoi, ...adesso].join('\n'),
      domanda: daModello ? '' : interno ? suoi[suoi.length - 1] || '' : adesso[0],
    };
  }

  global.SN_PAROLE_UTENTE = Object.freeze({ scritta, testi, delTurno });
})(typeof globalThis !== 'undefined' ? globalThis : self);
