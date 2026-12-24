// La stessa critica rimandata a correzione in sospeso: è la risposta persa, e la fase 2 si ridà qualunque sia il commit.
// La regola è una per dispatch e verify-local; il server ha la sua metà (sameVerdictReplay in filo-security).

import { createRequire } from 'node:module';
import { INIZIO_GIRI_PASSATI } from './prove-tolte.mjs';

// Si carica solo qui: la copia degli strumenti fissati importa questo file anche senza src/.
function aCapoVeri(testo) {
  if (!globalThis.SN_VERIFIER_ROUND) createRequire(import.meta.url)('../../src/shared/verifierRound.js');
  return globalThis.SN_VERIFIER_ROUND.normalizeCritique(testo);
}

// La riga sulle prove dei giri passati la scrive lo strumento dal diff: dopo un commit della correzione può cambiare.
function scrittaDaChiVerifica(testo) {
  const t = ROUND.normalizeCritique(testo).trim();
  if (!t.startsWith(INIZIO_GIRI_PASSATI)) return t;
  const a = t.indexOf('\n');
  return a < 0 ? '' : ROUND.normalizeCritique(t.slice(a + 1)).trim();
}

/** `scritta` è la critica già registrata (`registrata`)? PURA. */
export function criticaRimandata(registrata, scritta) {
  const a = scrittaDaChiVerifica(registrata);
  return !!a && a === scrittaDaChiVerifica(scritta);
}

/** Per dispatch: la critica di QUESTO biglietto con la correzione in sospeso, com'era registrata e col suo commit, o null. PURA. */
export function rinvioInSospeso(state, scritta) {
  if (!state || state.criticaNelGiro !== true || state.verifierVerdict !== 'fix-pending' || !state.verifierSha) return null;
  return criticaRimandata(state.verifierCritique, scritta) ? { critica: state.verifierCritique, sha: state.verifierSha } : null;
}

/** La critica com'è da registrare: gli a capo di chi scrive si leggono prima di metterle davanti la riga. PURA. */
export function conGiriPassati(riga, scritta) {
  const t = ROUND.normalizeCritique(scritta);
  return riga ? `${riga}\n${t}` : t;
}
