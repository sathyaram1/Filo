// Il ritiro di una segnalazione da parte di chi l'ha mandata (#1400): dalla coda d'invio se non è ancora partita, dal
// server se è arrivata. Quali si ritirano lo decide solo `siRitira`, per la pagina e per la chat. L'elenco dice «ritirata»
// solo quando è vero, o quando il ritiro lo finisce la coda. Prove: tests/unit/ritiroSegnalazione.test.mjs.
'use strict';

const { riaperture } = require('./codeManutenzione');

const NON_TROVATA = 'Questa segnalazione non è più nel tuo elenco.';
const GIA_RISOLTA = 'È già stata sistemata: la correzione arriva con la prossima versione di Filo.';
const NON_PIU = {
  non_partita: 'Questa segnalazione non è mai partita: non c’è niente da ritirare.',
  chiusa: 'Questa segnalazione è già chiusa.',
};
const NON_TUA = 'Da qui non si può ritirare: non risulta mandata da questa copia di Filo.';
const NON_TUA_OWNER = 'Le tue segnalazioni si chiudono da Gestione.';
const RETE = 'Non riesco a raggiungere il server: la segnalazione non è stata ritirata. Controlla la connessione e riprova.';

/**
 * Una segnalazione che chi legge può ritirare adesso. `segno`: quello di chi manda da qui (feedbackIngresso.mittente).
 * Una arrivata senza segno, o con quello di un altro, è di un altro computer, dell'owner o di prima che Filo lo tenesse:
 * il server risponderebbe sempre di no. PURA.
 */
function siRitira(voce, segno) {
  if (!voce) return false;
  if (voce.stato === 'in_partenza') return true;
  return voce.stato === 'inviata' && !!voce.mittente && voce.mittente === segno;
}

const segnoDiQui = async (ingresso) => {
  try { return (await (ingresso || globalThis.SN_FEEDBACK_INGRESSO).mittente()) || ''; } catch (_) { return ''; }
};

/** Le voci come le vede la pagina: con `siRitira`, senza il segno di chi le ha mandate. */
async function perLaPagina(voci, { ingresso } = {}) {
  const segno = await segnoDiQui(ingresso);
  return voci.map(({ mittente, ...v }) => ({ ...v, siRitira: siRitira({ ...v, mittente }, segno) }));
}

/** Perché una voce che `siRitira` esclude non si ritira, detto a chi legge. PURA. */
function nonSiRitira(voce, { dallOwner = () => false } = {}) {
  if (voce.stato !== 'inviata') return NON_PIU[voce.stato] || GIA_RISOLTA;
  return dallOwner() ? NON_TUA_OWNER : NON_TUA;
}

/** → { ok:true } | { ok:false, error }: la frase è già quella per chi legge. */
async function ritiraSegnalazione(id, { mie, coda, ingresso, dallOwner = () => false } = {}) {
  const Mie = mie || globalThis.SN_SEGNALAZIONI_MIE;
  const Coda = coda || globalThis.SN_FEEDBACK_OUTBOX;
  const Ingresso = ingresso || globalThis.SN_FEEDBACK_INGRESSO;
  const trova = async () => ((await Mie.elenco()) || []).find((v) => v.id === String(id || ''));
  let voce = await trova();
  if (!voce) return { ok: false, error: NON_TROVATA };
  if (voce.stato === 'ritirata') return { ok: true };
  if (!siRitira(voce, await segnoDiQui(Ingresso))) return { ok: false, error: nonSiRitira(voce, { dallOwner }) };

  // Un «Ancora rotto?» scritto in manutenzione (#2825) aspetta in una coda sua, che quella dei feedback non conosce.
  const inAttesa = await riaperture.trova((d) => d.voce === voce.id);
  if (inAttesa) {
    if (await riaperture.ritira(inAttesa)) {
      await Mie.ritirata(voce.id);
      return { ok: true };
    }
    voce = (await trova()) || voce; // partita mentre la si ritirava: da qui la ritira il server, col suo id
  }

  const doc = voce.feedbackId || voce.id;
  const inCoda = await Coda.annulla(voce.id);
  if (inCoda.tolta) {
    // Un tentativo fallito può essere arrivato lo stesso, con la risposta persa per strada: finché il server non ha
    // risposto sul ritiro, la coda lo riprova da sola.
    if (inCoda.tentata) {
      try { await Ingresso.ritira(doc); } catch (e) { if (!e || !e.rifiutato) await Coda.ritiraAppenaPuo(doc); }
    }
    await Mie.ritirata(voce.id);
    return { ok: true };
  }
  try {
    const r = await Ingresso.ritira(doc);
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

module.exports = { ritiraSegnalazione, siRitira, perLaPagina, nonSiRitira };
