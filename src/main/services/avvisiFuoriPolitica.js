// Gli avvisi che contano come detti solo quando arrivano davanti agli occhi (#1478.1): l'host che la politica esclude
// (#1478), uno per host e motivo, il ripiego sui crediti di Filo (#662.1), il giudizio AI dei siti fermo dal limite
// (#1310). Niente Electron: chi lo crea dice dove si mostrano (la barra della finestra davanti, #1509).
// Regole: tests/unit/avvisiFuoriPolitica.test.mjs.
'use strict';

const crypto = require('node:crypto');

// Una pagina tradotta a pezzi dallo stesso host non ne impila cinquanta: la pausa parte da quando uno si è visto.
const PAUSA_MS = 10 * 60 * 1000;

// `manda(messaggio)` lo mostra se c'è chi lo vede adesso, e lo dice con true; altrimenti resta in coda.
function crea({ manda, ora = Date.now, nuovoId = () => crypto.randomUUID() } = {}) {
  const mostrati = new Map(); // chiave → quando si è visto
  const inCoda = new Map(); // chiave → { messaggio, alMostrare, dettoAltrove }

  // `dettoAltrove(davanti)` della voce dice se la scheda davanti (`davanti.scheda`, o quella che sa lui) lo mostra già
  // in un altro modo: allora esce dalla coda senza partire, e la pausa la tiene lui.
  function giaDetto(k, voce, davanti) {
    let detto = false;
    try { detto = typeof voce.dettoAltrove === 'function' && voce.dettoAltrove(davanti || {}) === true; } catch (_) {}
    if (detto && inCoda.get(k) === voce) inCoda.delete(k);
    return detto || inCoda.get(k) !== voce;
  }

  // Lo stesso oggetto a ogni offerta: entra nel filo una volta sola (accaduti.avviso). `manda` che risponde true l'ha
  // mostrato davanti agli occhi (la barra della finestra davanti, #1509): è preso lì.
  function offri(k, voce) {
    if (giaDetto(k, voce)) return false;
    let mostrato = false;
    try { mostrato = manda(voce.messaggio) === true; } catch (_) {}
    if (mostrato) prendi(voce.messaggio.avviso);
    return true;
  }

  // `componi()` dà { messaggio, alMostrare?, dettoAltrove? }: si scrive solo se l'avviso parte davvero.
  function avvisa(chiave, componi) {
    const k = String(chiave || '');
    if (!k || ora() - (mostrati.get(k) || 0) < PAUSA_MS) return null;
    let voce = inCoda.get(k);
    if (!voce) {
      const c = componi() || {};
      if (!c.messaggio) return null;
      voce = { messaggio: { ...c.messaggio, avviso: nuovoId() }, alMostrare: c.alMostrare, dettoAltrove: c.dettoAltrove };
      inCoda.set(k, voce);
    }
    return offri(k, voce) ? voce.messaggio : null;
  }

  // Li prende la pagina che li mostra adesso (`davanti.scheda`): da qui parte la pausa. Con `id` solo quello, senza
  // tutti quelli in coda.
  function prendi(id, davanti) {
    const presi = [];
    for (const [k, voce] of [...inCoda]) {
      if (id && voce.messaggio.avviso !== id) continue;
      if (giaDetto(k, voce, davanti)) continue;
      inCoda.delete(k);
      mostrati.set(k, ora());
      try { if (typeof voce.alMostrare === 'function') voce.alMostrare(); } catch (_) {}
      presi.push(voce.messaggio);
    }
    return presi;
  }

  // Tornati su Filo da una parte che non dà il fuoco alla pagina (la barra delle schede): si offrono di nuovo.
  function riproponi() {
    for (const [k, voce] of [...inCoda]) offri(k, voce);
  }

  // Detto altrove, o non più vero: esce dalla coda senza contare come visto, e la sua pausa la tiene chi lo ritira.
  function ritira(chiave) {
    const k = String(chiave || '');
    inCoda.delete(k);
    mostrati.delete(k);
  }

  const inAttesa = () => [...inCoda.values()].map((v) => v.messaggio);
  return { avvisa, prendi, inAttesa, riproponi, ritira };
}

// Le varianti dell'avviso di una risposta fuori politica: la chiave con cui si conta fra gli errori visti → il testo.
// Ogni avviso mostrato si conta, qualunque variante (#1461.4).
const VARIANTI = Object.freeze({
  pesi_aperti_violati: 'toast_open_weights_violated',
  fornitore_escluso: 'toast_served_excluded',
  non_dal_produttore: 'toast_served_not_producer',
});
function varianteDi(why, openWeightsOnly) {
  if (why === 'not-producer') return 'non_dal_produttore';
  return openWeightsOnly === true ? 'pesi_aperti_violati' : 'fornitore_escluso';
}

// `t` traduce, `azione` è il nome della richiesta, `produttore` chi solo vende il modello, `conta` registra l'errore visto.
function componiFuoriPolitica({ why, openWeightsOnly, servedBy, model, azione, produttore, tipo, t, conta }) {
  const chiave = varianteDi(why, openWeightsOnly);
  const text = chiave === 'non_dal_produttore'
    ? t(VARIANTI[chiave], servedBy, produttore || 'il suo produttore')
    : t(VARIANTI[chiave], servedBy);
  return {
    messaggio: { type: tipo, text, duration: 8000, segnala: t('segnala_fuori_politica', azione, model || '—', servedBy), tipo: chiave },
    alMostrare: () => conta(`avviso:${chiave}`),
  };
}

module.exports = { crea, PAUSA_MS, VARIANTI, componiFuoriPolitica };
