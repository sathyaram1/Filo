// routine-role.mjs — chi è l'istanza che sta lavorando, adesso, in questa
// directory.
//
// PERCHÉ ESISTE (feedback #443)
//   In dashboard i feedback aperti dalle automazioni erano tutti indistinguibili:
//   uno trovato esplorando l'app, uno nato mentre si implementava una spec e uno
//   segnalato da chi verificava il lavoro di un altro arrivavano con la stessa
//   identità, e a colpo d'occhio sembravano tutti "esplorazioni". Distinguere
//   serve a leggere la coda: un ritrovamento del verificatore parla del lavoro
//   appena fatto, un ritrovamento dell'esploratore parla dell'app in generale.
//
//   La provenienza NON può dipendere dal fatto che il worker si ricordi di
//   passare una bandierina: è esattamente il motivo per cui, prima di questo,
//   un solo feedback su decine risultava "esplorazione" — l'unica volta che
//   qualcuno se ne era ricordato. Quindi la scrive il dispatcher, che il ruolo
//   lo SA per costruzione. Da quando le consegne passano dal canale autenticato
//   è il server a timbrare la provenienza, leggendola dal biglietto: qui resta
//   la traccia locale di chi sta girando adesso in questa directory.
//
// IL FILE
//   `.claude/routine-role.json`, accanto a `.claude/branch-expect.json` e con la
//   stessa natura: EFFIMERO, locale alla macchina, gitignorato. Vale finché non
//   arriva il worker successivo (i worker delle routine girano uno alla volta).
//   Un file più vecchio di MAX_AGE_MS viene ignorato: meglio una provenienza
//   generica che una sbagliata.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from './lanci-nascosti.cjs';
import { resolve } from 'node:path';
import { leggiMarcatoreBiglietto, ticketFile } from './routine-ticket.mjs';
import { pinnedRepoRoot, repoMarkFile } from './tools-pin.mjs';

// Oltre questa età il marcatore non è più credibile (una sessione di routine
// dura ore, non giorni): meglio "automazione" generica che l'etichetta sbagliata.
export const MAX_AGE_MS = 12 * 60 * 60 * 1000;

// I ruoli che il dispatcher può consegnare. Un valore fuori da qui viene
// scartato: il marcatore finisce nell'identità pubblica del feedback, quindi
// non deve poter contenere testo arbitrario.
export const KNOWN_ROLES = ['verifier', 'secaudit', 'fixer', 'new-work', 'risposta', 'smistamento', 'compito', 'manutentore', 'perizia'];

export function roleFile(root) {
  return resolve(root, '.claude', 'routine-role.json');
}

/** Normalizza un ruolo: stringa nota, oppure '' (sconosciuto). PURA. */
export function normalizeRole(role) {
  const r = String(role || '').trim().toLowerCase();
  return KNOWN_ROLES.includes(r) ? r : '';
}

/**
 * Il marcatore è ancora valido? PURA (testabile senza toccare il disco).
 * @param {{role?: string, since?: string}} marker
 * @param {number} nowMs
 */
export function isFresh(marker, nowMs = Date.now(), maxAgeMs = MAX_AGE_MS) {
  if (!marker || !normalizeRole(marker.role)) return false;
  const t = Date.parse(String(marker.since || ''));
  if (!Number.isFinite(t)) return false;
  return nowMs - t <= maxAgeMs && nowMs - t >= -60 * 1000; // tolleranza di un minuto sull'orologio
}

// `dal`: in un giro di riallineamento, il commit che aveva passato la verifica. finish:check
// sceglie gli spec anche dai file del lavoro che il riallineamento ha toccato: i conflitti.
// `main`: origin/main alla presa in carico, il minimo che la punta riallineata deve contenere (#2236).
export function writeRole(root, role, { dal = '', main = '' } = {}) {
  const r = normalizeRole(role);
  if (!r) return null;
  try {
    mkdirSync(resolve(root, '.claude'), { recursive: true });
    const sha = String(dal || '').trim();
    const presa = String(main || '').trim().toLowerCase();
    const marker = {
      role: r, since: new Date().toISOString(),
      ...(/^[0-9a-f]{7,40}$/i.test(sha) ? { dal: sha } : {}),
      ...(/^[0-9a-f]{40}$/.test(presa) ? { mainAllaPresa: presa } : {}),
    };
    writeFileSync(roleFile(root), JSON.stringify(marker, null, 2) + '\n', 'utf8');
    return marker;
  } catch (_) {
    // Best-effort: non sapere chi siamo è una perdita di informazione, non un
    // motivo per non consegnare il lavoro.
    return null;
  }
}

export function clearRole(root) {
  try {
    const f = roleFile(root);
    if (existsSync(f)) rmSync(f, { force: true });
  } catch (_) { /* best-effort */ }
}

function readMarkerFrom(dir) {
  try {
    const f = roleFile(dir);
    if (!existsSync(f)) return null;
    const o = JSON.parse(readFileSync(f, 'utf8'));
    return o && typeof o === 'object' ? o : null;
  } catch (_) {
    return null;
  }
}

/**
 * Il marcatore valido dell'istanza corrente, o null.
 *
 * Precedenza: marcatore di QUESTA directory > marcatore del checkout
 * principale. L'ultimo passaggio serve ai ruoli che lavorano dentro una
 * cartella di lavoro separata (`.claude/worktrees/…`): lì `.claude/` è
 * un'altra cartella, ma il marcatore l'ha scritto il dispatcher nel checkout
 * principale.
 */
export function readMarker(root, { now = Date.now(), conta = () => true } = {}) {
  const here = readMarkerFrom(root);
  if (isFresh(here, now) && conta(roleFile(root))) return here;
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (common) {
      const main = readMarkerFrom(resolve(common, '..'));
      if (isFresh(main, now) && conta(roleFile(resolve(common, '..')))) return main;
    }
  } catch (_) { /* niente git o repo nudo: pazienza */ }
  return null;
}

/** Il ruolo dell'istanza corrente, o '' se non si sa. La variabile d'ambiente vince sul marcatore. */
export function readRole(root, { now = Date.now(), env = process.env } = {}) {
  const fromEnv = normalizeRole(env && env.FILO_ROUTINE_ROLE);
  if (fromEnv) return fromEnv;
  const m = readMarker(root, { now });
  return m ? normalizeRole(m.role) : '';
}

/**
 * Questa istanza è una routine? L'unica regola: chi deve saperlo chiede qui, mai a FILO_ROUTINE da sola. In cloud ogni
 * chiamata della shell riparte senza l'export (#1966): valgono anche biglietto e ruolo che dispatch scrive nella
 * cartella, e gli strumenti che girano dalla copia fissata dal preflight, che esiste solo in un giro.
 */
export function isRoutineInstance(root, { env = process.env, now = Date.now(), copiaDelGiro = (o = {}) => !!pinnedRepoRoot() && (!o.conta || o.conta(repoMarkFile())), conta = () => true } = {}) {
  const dichiarata = String((env && env.FILO_ROUTINE) || '').trim();
  if (dichiarata && dichiarata !== '0') return true;
  if (String((env && env.FILO_ROUTINE_TICKET) || '').trim()) return true;
  if (normalizeRole(env && env.FILO_ROUTINE_ROLE)) return true;
  // `conta(file)`: chi decide un confine di fiducia scarta i segni che il repo stesso può portare (unit-sul-pc.mjs).
  const biglietto = leggiMarcatoreBiglietto(root);
  if (biglietto && String(biglietto.ticket || '').trim() && conta(ticketFile(root))) return true;
  if (readMarker(root, { now, conta })) return true;
  return !!copiaDelGiro({ conta });
}
