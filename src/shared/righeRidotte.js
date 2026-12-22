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

  function sfoltisci(v) {
    if (typeof v === 'string') return estratto(v, PARERE_MAX);
    if (Array.isArray(v)) return v.map(sfoltisci);
    if (!v || typeof v !== 'object') return v;
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = INTERI.includes(k) ? x : sfoltisci(x);
    return out;
  }

  /** Una copia leggera col segno `_ridotta`. Un `pipeline` rimasto cifrato non si tocca: dice che non si legge. */
  function riduci(fb) {
    if (!fb || typeof fb !== 'object') return fb;
    const out = { ...fb, _ridotta: true };
    if (typeof fb.text === 'string' && fb.text.length > TESTO_MAX) {
      out.text = estratto(fb.text.trim().slice(0, TESTO_MAX * 8).replace(/\s+/g, ' '), TESTO_MAX);
    }
    if (fb.pipeline && typeof fb.pipeline === 'object') out.pipeline = sfoltisci(fb.pipeline);
    return out;
  }

  /** Rimette sulla riga, al suo posto, ciò che le era stato tolto. Falso se nel frattempo la riga è cambiata. */
  function completa(fb, intera) {
    if (!fb || !fb._ridotta || !intera || fb._updateTime !== intera._updateTime) return false;
    for (const k of ['text', 'pipeline']) if (intera[k] !== undefined) fb[k] = intera[k];
    delete fb._ridotta;
    return true;
  }

  global.SN_RIGHE_RIDOTTE = { TESTO_MAX, PARERE_MAX, riduci, completa };
})(typeof globalThis !== 'undefined' ? globalThis : self);

if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.SN_RIGHE_RIDOTTE;
