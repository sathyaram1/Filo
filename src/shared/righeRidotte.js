// La riga leggera della Gestione (#3413): un estratto del testo e del giudizio, quanto basta a titolo, scheda e segni.
// Il resto lo tiene il main, che lo ridà a chi apre il dettaglio e a chi cerca. Prove: tests/unit/righeRidotte.test.mjs.
(function (global) {
  'use strict';

  // Il titolo di ripiego usa le prime sei parole, al più 60 caratteri: qui ci sta sempre.
  const TESTO_MAX = 300;
  // I pareri dei giudici si leggono nel dettaglio; codici, numeri e classi sono più corti di così e restano interi.
  const PARERE_MAX = 120;
  // La frase breve del filtro d'ingresso si legge nel segno della riga.
  const INTERI = ['breve'];

  const estratto = (s, max) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

  // Lo stesso oggetto se non c'era niente da togliere.
  function sfoltisci(v) {
    if (typeof v === 'string') return estratto(v, PARERE_MAX);
    if (!v || typeof v !== 'object') return v;
    let out = v;
    for (const k of Object.keys(v)) {
      const x = INTERI.includes(k) ? v[k] : sfoltisci(v[k]);
      if (x === v[k]) continue;
      if (out === v) out = Array.isArray(v) ? v.slice() : { ...v };
      out[k] = x;
    }
    return out;
  }

  // I soli campi che viaggiano accorciati, ognuno col suo taglio. Chi li rimette, li chiede o li toglie passa dalle
  // funzioni qui sotto: un elenco copiato altrove farebbe passare un estratto per il testo intero.
  const TAGLI = {
    text: (v) => (typeof v === 'string' && v.length > TESTO_MAX
      ? estratto(`${v.trim().slice(0, TESTO_MAX * 8).replace(/\s+/g, ' ')} `, TESTO_MAX) : v),
    pipeline: (v) => (v && typeof v === 'object' ? sfoltisci(v) : v),   // cifrato è una stringa, e resta com'è
  };
  const CAMPI = Object.freeze(Object.keys(TAGLI));

  /** Una copia leggera col segno `_ridotta`, o la riga stessa se era già corta. */
  function riduci(fb) {
    if (!fb || typeof fb !== 'object') return fb;
    let out = fb;
    for (const k of CAMPI) {
      const v = TAGLI[k](fb[k]);
      if (v === fb[k]) continue;
      if (out === fb) out = { ...fb, _ridotta: true };
      out[k] = v;
    }
    return out;
  }

  /** Quello che serve a `completa`, e niente di più: è ciò che il main manda a chi apre il dettaglio. */
  function interi(fb) {
    const out = { _id: fb._id, _updateTime: fb._updateTime };
    for (const k of CAMPI) out[k] = fb[k];
    return out;
  }

  /** Mette su `fb` i campi interi di `intera` e toglie il segno. Che siano della stessa versione lo sa chi chiama. */
  function riporta(fb, intera) {
    for (const k of CAMPI) if (intera[k] !== undefined) fb[k] = intera[k];
    delete fb._ridotta;
    return fb;
  }

  /** Rimette sulla riga, al suo posto, ciò che le era stato tolto. Falso se nel frattempo la riga è cambiata. */
  function completa(fb, intera) {
    if (!fb || !fb._ridotta || !intera || fb._updateTime !== intera._updateTime) return false;
    riporta(fb, intera);
    return true;
  }

  /** Toglie da `fb` gli estratti col loro segno, per metterla sopra un documento intero. Una riga intera resta com'è. */
  function senzaEstratti(fb) {
    if (!fb._ridotta) return fb;
    for (const k of CAMPI) delete fb[k];
    delete fb._ridotta;
    return fb;
  }

  global.SN_RIGHE_RIDOTTE = { TESTO_MAX, PARERE_MAX, CAMPI, riduci, interi, riporta, completa, senzaEstratti };
})(typeof globalThis !== 'undefined' ? globalThis : self);

if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.SN_RIGHE_RIDOTTE;
