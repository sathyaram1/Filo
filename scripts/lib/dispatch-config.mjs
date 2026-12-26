// Configurazione di dispatch: le due radici, il ramo principale, le regole del giro e l'interruttore delle routine.
// Si calcola qui una volta: gli altri pezzi di dispatch la importano, non la ricalcolano dal loro import.meta.url.
// Il contratto di dispatch sta nell'intestazione di scripts/dispatch.mjs, che riesporta ogni nome di qui.

import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { stateDir } from './branch-integrity.mjs';
import { repoDelLavoro, TOOLS_ROOT } from './tools-pin.mjs';
import { routineFault, withRetry } from './dispatch-git.mjs';

// DUE radici, e tenerle separate è il punto (lib/tools-pin.mjs):
//   ROOT       il PROGETTO, dove si lavora e dove parla git;
//   TOOLS_ROOT gli STRUMENTI che stanno girando, che in cloud sono una copia
//              fuori dal progetto — perché il progetto, appena si apre il ramo
//              di un feedback, si porta dietro gli strumenti di QUEL ramo.
// Quando gli strumenti sono una copia fissata, il progetto lo dicono loro: non
// si chiede a nessuno di ricordarsi di passarlo.
export const ROOT = repoDelLavoro();
// Lo stato locale e' solo un ripiego: quello vero vive sul server. Sta fra i
export const STATE_DIR = stateDir(ROOT);
// Le ricette dei ruoli seguono gli STRUMENTI, non il progetto: su un ramo
// vecchio anche le istruzioni sarebbero vecchie.
export const ROLES_DIR = resolve(TOOLS_ROOT, 'routines', 'roles');
export const MAIN_BRANCH = process.env.FILO_MAIN_BRANCH || 'main';

// Il documento che dice alle routine come devono comportarsi: acceso/spento,
// tentativi del loop. Leggibile SENZA credenziali
// (le regole lo aprono in lettura, la scrittura resta all'owner) — vedi
// fetchRoutineConfig per il perché.
const ROUTINES_DOC = 'config/routines';

// I bilanci dei giri di correzione, uno per livello (feedback #561: cap3 per
// i rilievi di livello 3, cap2 per i 2, cap1 per gli 1) li CONSUMA il SERVER quando
// registra la critica, coi numeri che l'owner scrive in config/routines: qui
// non esistono, nemmeno come riferimento (fino al 2026-09-16 c'era una copia
// del default con un paracadute 5/2/0, e un numero che nessuno applica è un
// numero che mente). I bilanci residui si stampano come arrivano nella
// risposta del server (verifierReplyText).

// Le regole del giro (feedback #561): il parser della critica coi livelli e
// la decisione su cosa si corregge. Dagli
// STRUMENTI, per la stessa ragione dei dati qui sopra. Il paracadute è un
// parser minimo: senza il modulo la critica arriva comunque al server, che ha
// la sua copia delle regole e decide lui.
export const VERIFIER_ROUND = (() => {
  try {
    const req = createRequire(import.meta.url);
    req(resolve(TOOLS_ROOT, 'src', 'shared', 'verifierRound.js'));
    if (globalThis.SN_VERIFIER_ROUND && typeof globalThis.SN_VERIFIER_ROUND.parseFindings === 'function') return globalThis.SN_VERIFIER_ROUND;
  } catch (_) { /* checkout senza il modulo: paracadute */ }
  return {
    parseFindings(text) {
      const findings = [];
      for (const line of String(text || '').split('\n')) {
        const m = /^\s*\[\s*(?:([1-3])\s*[iI]|([eE]))\s*(\?)?\s*\]\s*(.+)$/.exec(line);
        if (m) findings.push({ level: m[1] ? Number(m[1]) : null, sede: m[2] ? 'e' : 'i', text: m[4].trim(), decision: m[3] === '?' });
      }
      return { summary: '', findings, rifiutati: [] };
    },
    formatFinding(f) { return `- [${f.sede === 'e' ? 'e' : `${f.level}i`}${f.decision ? '?' : ''}] ${f.text}`; },
    formatFindings(list) { return (list || []).map((f) => this.formatFinding(f)).join('\n'); },
    primaFrase(text) { return String(text || '').split('\n')[0].trim().slice(0, 120); },
    groupLabel(g) { return g.tipo; },
    RILIEVI_CHE_FERMANO: 'Rilievi interni che non si possono correggere da soli: decide l\'owner.',
    dueDaParteRiga() { return ''; },
    // Senza il modulo la consegna arriva al server, che applica la stessa regola.
    consegnaSenzaCommit() { return ''; },
  };
})();

/**
 * Legge le impostazioni che l'owner detta alle routine dalla tab Automazioni.
 *
 * PERCHÉ NON È PIÙ UNA LETTURA "BEST-EFFORT" (2026-08-13)
 *   Stavano in `config/automation`, leggibile solo con un bearer admin, e la
 *   lettura era best-effort: senza credenziale si ricadeva sui default **senza
 *   dirlo**. Ma nelle macchine delle routine quella credenziale non c'è mai
 *   (è la causa del registro worker sempre vuoto, feedback #451): quindi
 *   nessuna di quelle impostazioni ha MAI raggiunto una routine cloud. In dashboard sembravano attivi, nei fatti non lo erano.
 *
 *   Ora vivono in `config/routines`, che le regole rendono leggibile da chiunque
 *   e scrivibile solo dall'owner (dentro c'è solo come devono comportarsi le
 *   routine, niente di segreto). Si legge con la sola chiave pubblica: non c'è
 *   nessuna credenziale che possa mancare.
 *
 * FAIL CLOSED (scelta owner)
 *   Se il documento non si riesce a leggere — rete giù, Firestore in errore —
 *   la lettura FALLISCE dichiarandolo, e il giro si ferma. Un interruttore che
 *   in caso di dubbio lascia lavorare non è un interruttore: il prezzo è un giro
 *   saltato ogni tanto, il guadagno è che "spento" vuol dire spento.
 *   Documento mai scritto (404) NON è un dubbio: è "l'owner non ha mai toccato
 *   niente" ⇒ comportamento storico (routine accese, coi default).
 *
 * @returns {Promise<{enabled?:boolean}>}
 * @throws {Error} con `faultKind` se il documento non è leggibile.
 */
export async function fetchRoutineConfig() {
  const fa = await import('./firestore-auth.mjs');
  // `FILO_ROUTINE_CONFIG_URL`: da dove si legge l'interruttore. Esiste per i
  // controlli, che devono poter esercitare il giro intero senza rete — non è
  // un segreto e non cambia niente in produzione, dove non è impostata.
  const url = process.env.FILO_ROUTINE_CONFIG_URL
    || `${fa.FIRESTORE_BASE}/${ROUTINES_DOC}?key=${fa.FIREBASE_API_KEY}`;
  // Lo stesso documento lo rileggevano dispatch e verify-local a ogni
  // invocazione, decine di volte per sessione. La copia vale un minuto: oltre,
  // un interruttore che l'owner ha appena spento potrebbe non essere ancora
  // arrivato, e qui «spento» deve voler dire spento (#680).
  const copia = await import('./config-routine-copia.mjs');
  const attiva = copia.copiaAttiva(process.env);
  const pronta = attiva ? copia.campiDaCopia(url) : null;
  if (pronta) return parseRoutineConfig(pronta.fields);
  const read = async () => {
    const res = await fetch(url);
    // Mai scritto (404) = «l'owner non ha mai toccato niente»: default, e vale
    // la pena ricordarselo come qualsiasi altra risposta.
    if (res.status === 404) { if (attiva) copia.salvaCampiInCopia(url, {}); return {}; }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const fields = (json && json.fields) || {};
    if (attiva) copia.salvaCampiInCopia(url, fields);
    return parseRoutineConfig(fields);
  };
  try {
    return await withRetry(read, `lettura di ${ROUTINES_DOC}`);
  } catch (e) {
    throw routineFault('transient', `impostazioni delle routine illeggibili (${e?.message || e}): non posso sapere se sono accese, quindi mi fermo`);
  }
}

/**
 * Traduce i campi Firestore del doc delle routine in valori JS. Pura (testata
 * in tests/unit/dispatch.test.mjs). Solo i `false` ESPLICITI spengono: campo
 * assente o di tipo sbagliato = comportamento storico.
 */
export function parseRoutineConfig(fields) {
  const f = fields && typeof fields === 'object' ? fields : {};
  const out = {};
  if (f.enabled && typeof f.enabled.booleanValue === 'boolean') out.enabled = f.enabled.booleanValue;
  return out;
}

/**
 * L'interruttore master, risolto: `FILO_ROUTINES_ENABLED` (override locale, per
 * le prove e per le sessioni dell'owner) batte il valore remoto; assente
 * ovunque = acceso, che è il comportamento storico.
 * Pura (testata in tests/unit/dispatch.test.mjs).
 */
export function resolveRoutinesEnabled({ envRaw, remote } = {}) {
  const env = String(envRaw ?? '').trim().toLowerCase();
  if (['0', 'false', 'off', 'no'].includes(env)) return false;
  if (['1', 'true', 'on', 'yes'].includes(env)) return true;
  return remote !== false;
}

// Il log dei worker (`config/automation.workerLog`, tab Automazioni della
// dashboard) lo scrive il SERVER al rilascio di ogni biglietto (feedback #451):
// è l'unico che sa per certo che un worker sta partendo e con che ruolo, e le
// macchine delle routine non hanno credenziali Firestore. Qui non c'è più
// niente da scrivere.
