// Il ritiro di un feedback da parte della sessione che l'ha aperto (#3137): chi può ritirare cosa, la nota fissa, e lo
// stato in cui la fiducia tolta lascia una pratica. Niente rete: la scrittura sta in owner-feedback.mjs (ritira).
// Prove: tests/unit/ritiroFeedback.test.mjs.

import '../../src/shared/feedbackStatus.js';
import '../../src/shared/mittenti.js';
import '../../src/shared/manageReview.js';
import { NOTE_FISSE } from './note-fisse.mjs';

const MR = () => globalThis.SN_MANAGE_REVIEW;
const MT = () => globalThis.SN_MITTENTI;

/** La nota del ritiro, composta qui: il sostituto è un numero, e nessun testo della sessione ci finisce dentro. */
export function notaRitiro({ sostituitoDa = '' } = {}) {
  return NOTE_FISSE.ritirato({ sostituitoDa: String(sostituitoDa || '').replace(/^#+/, '') });
}

export const MOTIVO_RITIRO = 'ritirato';

/**
 * La sessione con l'impronta di biglietto `fpSessione` può ritirare `fb` (campi in chiaro: clientId, senderProof,
 * status, pipeline, statusPublic, resolvedInVersion, `biglietto` = l'impronta registrata alla nascita)? PURA.
 * @returns {{ ok: true, senzaBiglietto?: true } | { ok: false, motivo: string }}
 */
export function ritiroVietato(fb, { fpSessione = '' } = {}) {
  if (!fb) return { ok: false, motivo: 'feedback non trovato' };
  const status = String(fb.status || '').trim();
  if (!globalThis.SN_FB_STATUS.isCanonical(status)) return { ok: false, motivo: 'lo stato non si legge: non so dove sta' };
  const classe = fb.senderProof === 'admin' ? MT().classifica(fb).classe : '';
  if (classe !== 'sessione_locale') {
    const chi = classe === 'owner' ? 'l’ha aperto l’owner'
      : MT().diProcesso(fb) ? 'l’ha aperto una routine'
        : MT().nomeRiservato(fb.clientId) ? 'il mittente non porta la prova di una sessione locale'
          : 'è il feedback di un utente';
    return { ok: false, motivo: `${chi}, e si ritira solo un feedback aperto da una sessione locale: lo archivia l’owner, in Gestione` };
  }
  if (/^(attack|spam|suspicious_file)/.test(status)) return { ok: false, motivo: `è segnalato («${status}»): decide l’owner, in Gestione` };
  const segnalato = MR().segnalatoComeAttacco({ status, pipeline: fb.pipeline });
  if (segnalato) return { ok: false, motivo: `${segnalato}: decide l’owner, in Gestione` };
  if (/_confirmed$/.test(status)) return { ok: false, motivo: `«${status}» è una conferma dell’owner` };
  if (status !== 'todo' && !MR().isRicevutiStatus(status)) {
    const chiuso = String(fb.statusPublic || 'open') === 'closed' || ['done', 'archived', 'verified', 'ignored'].includes(status);
    return { ok: false, motivo: chiuso ? `è già chiuso («${status}»)` : `qualcuno l’ha già preso in carico («${status}»): da lì non si ritira` };
  }
  // Archiviato con la versione di una chiusura vale «fuso», e scioglierebbe chi lo aspetta (feedbackAttese.js, statoAttesa).
  if (String(fb.resolvedInVersion || '').trim()) return { ok: false, motivo: 'porta la versione di una chiusura di prima: archiviato varrebbe fuso per chi lo aspetta. Lo archivia l’owner, in Gestione' };
  const registrato = String(fb.biglietto || '');
  if (registrato && registrato !== String(fpSessione || '')) {
    return { ok: false, motivo: 'l’ha aperto un’altra sessione: lo ritira solo quella' };
  }
  return registrato ? { ok: true } : { ok: true, senzaBiglietto: true };
}

/**
 * Il sostituto di un ritiro: una sessione locale, diverso dal ritirato, e non chiuso (uno chiuso con la fusione
 * scioglierebbe chi aspettava il ritirato). PURA. '' = va bene.
 */
export function sostitutoVietato(m, { idRitirato = '' } = {}) {
  if (!m) return 'il sostituto non esiste';
  if (idRitirato && m.id === idRitirato) return 'il sostituto è lo stesso feedback';
  const classe = m.senderProof === 'admin' ? MT().classifica(m).classe : '';
  if (classe !== 'sessione_locale') return 'il sostituto non l’ha aperto una sessione locale';
  if (String(m.statusPublic || 'open') === 'closed' || ['done', 'archived', 'attack_confirmed', 'spam_confirmed'].includes(String(m.status || ''))) {
    return 'il sostituto è già chiuso: chi aspettava il ritirato si troverebbe sciolto senza lavoro';
  }
  if (!m.num) return 'il sostituto non ha un numero: le attese si scrivono per numero';
  return '';
}

// Gemello di fermoFiducia.seguiFiducia (filo-security): un lavoro server non fidato in questi stati il server lo porta
// nei Ricevuti, design «fidato».
const STATI_CHE_IL_FERMO_SPOSTA = Object.freeze(['todo', 'working', 'revision_capability', 'revision_security']);

/** Lo stato in cui finisce una pratica in `status` quando le si toglie la fiducia. PURA. */
export function statoDopoFiduciaTolta({ status, locale }) {
  return locale && STATI_CHE_IL_FERMO_SPOSTA.includes(String(status || '')) ? 'design' : String(status || '');
}
