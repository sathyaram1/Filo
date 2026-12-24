// Il ritiro di una segnalazione da parte di chi l'ha mandata (#1400): dalla coda d'invio se non è ancora partita, dal
// server se è arrivata. L'elenco dice «ritirata» solo quando è vero. Prove: tests/unit/ritiroSegnalazione.test.mjs.
'use strict';

const SI_RITIRA = ['in_partenza', 'inviata'];

const NON_TROVATA = 'Questa segnalazione non è più nel tuo elenco.';
const GIA_RISOLTA = 'È già stata sistemata: la correzione arriva con la prossima versione di Filo.';
const NON_TUA = 'Da qui non si può ritirare: è partita quando Filo non teneva ancora traccia di chi l’aveva mandata.';
const NON_TUA_OWNER = 'Le tue segnalazioni si chiudono da Gestione.';
const RETE = 'Non riesco a raggiungere il server: la segnalazione non è stata ritirata. Controlla la connessione e riprova.';

/** → { ok:true } | { ok:false, error }: la frase è già quella per chi legge. */
async function ritiraSegnalazione(id, { mie, coda, ingresso, dallOwner = () => false } = {}) {
  const Mie = mie || globalThis.SN_SEGNALAZIONI_MIE;
  const Coda = coda || globalThis.SN_FEEDBACK_OUTBOX;
  const Ingresso = ingresso || globalThis.SN_FEEDBACK_INGRESSO;
  const voce = ((await Mie.elenco()) || []).find((v) => v.id === String(id || ''));
  if (!voce) return { ok: false, error: NON_TROVATA };
  if (voce.stato === 'ritirata') return { ok: true };
  if (!SI_RITIRA.includes(voce.stato)) return { ok: false, error: GIA_RISOLTA };

  const inCoda = await Coda.annulla(voce.id);
  if (inCoda.tolta) {
    // Un tentativo fallito può essere arrivato lo stesso, con la risposta persa per strada.
    if (inCoda.tentata) await Ingresso.ritira(voce.feedbackId || voce.id).catch(() => null);
    await Mie.ritirata(voce.id);
    return { ok: true };
  }
  try {
    const r = await Ingresso.ritira(voce.feedbackId || voce.id);
    if (r.ok) {
      await Mie.ritirata(voce.id);
      return { ok: true };
    }
    if (r.reason === 'gia_risolto') return { ok: false, error: GIA_RISOLTA };
    return { ok: false, error: dallOwner() ? NON_TUA_OWNER : NON_TUA };
  } catch (e) {
    console.warn('[segnalazioni] ritiro non riuscito:', (e && e.message) || e);
    return { ok: false, riprova: true, error: e && e.rifiutato ? e.message : RETE };
  }
}

module.exports = { ritiraSegnalazione, SI_RITIRA };
