// Decifra i campi FENC1: dei feedback e i loro allegati per gli script dell'owner (l'app ha la sua copia in auth.js).
// La chiave privata la cerca in FILO_FEEDBACK_PRIVKEY e poi in tests/agent/.env (gitignorato, una volta per corsa); non la scrive mai.

import { createRequire } from 'node:module';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from './lanci-nascosti.cjs';

import { pinnedRepoRoot } from './tools-pin.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
// DUE radici (lib/tools-pin.mjs): i moduli condivisi si leggono accanto a
// QUESTO file, così una copia degli strumenti fuori dal progetto sa girare da
// sola; i ripieghi locali per la chiave (file dell'owner, git) devono invece
// guardare nel PROGETTO, che è altrove. Senza la seconda, da una copia si
// perdono entrambi i ripieghi e la coda torna illeggibile — è la "coda
// fantasma" dell'ondata #310, con un'altra causa.
const ROOT = resolve(__dirname, '..', '..');
const REPO_ROOT = pinnedRepoRoot(ROOT) || ROOT;

// Campi di testo da decifrare. S1.F2.1: aggiunto 'status' (cifrato quando gate on).
// S1.F2.2: aggiunto 'clientId' (cifrato quando gate on; clientIdHash resta in chiaro).
// 'statusPublic' NON è nella lista: è sempre in chiaro e non va toccato.
// 'priority' NON è qui (è un intero, non testo): ha logica dedicata sotto.
// #476: la revisione dell'owner (esito, commento, quando) viaggia cifrata —
// in chiaro diceva a chi aveva mandato un attacco che era stato beccato.
const TEXT_FIELDS = ['text', 'url', 'name', 'title', 'notes', 'reviewComment', 'reviewDecision', 'reviewedAt', 'status', 'clientId', 'diagnosi'];

// Carica feedbackCrypto.js (IIFE su globalThis) se non è già disponibile.
// NON ri-carica feedbackPublicKey.js se SN_FEEDBACK_PUBKEY è già definita:
// così i test (o chiunque inietti una pubkey di test prima di chiamare questo
// modulo) non vengono sovrascritta dalla chiave di produzione bakeata nel file.
function loadCrypto() {
  try {
    // Solo la pubkey se non già configurata (evita di sovrascrivere chiavi di test).
    if (globalThis.SN_FEEDBACK_PUBKEY === undefined) {
      require(resolve(ROOT, 'src', 'shared', 'feedbackPublicKey.js'));
    }
    // feedbackCrypto.js: sicuro da re-eseguire, è idempotente.
    if (!globalThis.SN_FEEDBACK_CRYPTO) {
      require(resolve(ROOT, 'src', 'shared', 'feedbackCrypto.js'));
    }
  } catch (e) {
    console.warn('[decrypt-feedback-fields] impossibile caricare crypto:', e?.message || e);
  }
}

// Estrae FILO_FEEDBACK_PRIVKEY da un file .env (null se assente/illeggibile).
function privKeyFromEnvFile(envFile) {
  if (!existsSync(envFile)) return null;
  try {
    const lines = readFileSync(envFile, 'utf8').split('\n');
    for (const line of lines) {
      const m = line.match(/^FILO_FEEDBACK_PRIVKEY\s*=\s*(.+)$/);
      if (m) return m[1].trim().replace(/^["']|["']$/g, '');
    }
  } catch (_) {}
  return null;
}

// Il ripiego sul disco si cerca una volta per corsa, anche quando non trova niente:
// cercato a ogni feedback costava un git per feedback, minuti su una lista (#1175).
let chiaveSulDisco;

function readPrivKey() {
  if (process.env.FILO_FEEDBACK_PRIVKEY) return process.env.FILO_FEEDBACK_PRIVKEY.trim();
  if (chiaveSulDisco === undefined) chiaveSulDisco = privKeyFromDisk();
  return chiaveSulDisco;
}

function privKeyFromDisk() {
  const local = privKeyFromEnvFile(join(REPO_ROOT, 'tests', 'agent', '.env'));
  if (local) return local;

  // Il .env è gitignorato, quindi un worktree non ce l'ha: senza risalire al checkout
  // principale uno script lanciato da lì non decifra niente e la coda sembra vuota.
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'],
      { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (common) {
      const fromMain = privKeyFromEnvFile(join(resolve(common, '..'), 'tests', 'agent', '.env'));
      if (fromMain) return fromMain;
    }
  } catch (_) { /* niente git / repo nudo: pazienza */ }

  return null;
}

// Esportato: i chiamanti (es. owner-feedback, feedbackThread) lo usano per
// DISTINGUERE "campo davvero con questo valore" da "campo illeggibile per
// chiave assente" — senza distinzione, un testo non decifrato passerebbe per
// il valore vero (es. verrebbe fuso e ricifrato dentro una conversazione).
export const PLACEHOLDER = '[cifrato — chiave privata non configurata]';

/**
 * Decifra i campi sensibili di un oggetto feedback.
 * Retrocompatibile: i valori non cifrati (vecchi feedback in chiaro) passano
 * invariati. Se la chiave privata non è disponibile, i campi FENC1: vengono
 * sostituiti con un placeholder leggibile invece di crashare.
 *
 * @param {object} fb        - L'oggetto feedback (non modificato in-place: ritorna copia).
 * @param {string} [privKey] - Chiave privata PKCS8 base64 (opzionale: di default
 *   usa FILO_FEEDBACK_PRIVKEY dall'env o dal file .env locale).
 * @returns {Promise<object>} Copia del feedback con i campi decifrati.
 */
export async function decryptFeedbackFields(fb, privKey) {
  if (!fb || typeof fb !== 'object') return fb;
  loadCrypto();
  const C = globalThis.SN_FEEDBACK_CRYPTO;

  // Recupera la chiave privata.
  const priv = privKey || readPrivKey();

  const out = { ...fb };
  for (const f of TEXT_FIELDS) {
    const v = out[f];
    if (!C || !C.isEncrypted(v)) continue; // chiaro o null: invariato
    if (!priv) {
      out[f] = PLACEHOLDER;
      continue;
    }
    try {
      const plain = await C.decrypt(v, priv);
      // #476: lo `status` viene cifrato a lunghezza fissa (imbottito di spazi)
      // perché il campo cifrato non riveli lo stato con la sola lunghezza. Qui
      // si toglie l'imbottitura, o ogni confronto con 'todo' fallirebbe.
      out[f] = f === 'status' ? plain.trim() : plain;
    } catch (e) {
      console.warn(`[decrypt-feedback-fields] decifratura campo "${f}" fallita:`, e?.message || e);
      out[f] = PLACEHOLDER;
    }
  }

  // S1.priority: `priority` è un intero (0-3), NON testo → logica dedicata.
  // Retrocompat: se è già un numero (legacy in chiaro) → invariato.
  // Se è una stringa FENC1: → decifra e riconverti a Number (parseInt).
  // Senza chiave privata: lascia invariato (non sostituire col placeholder testuale:
  // i consumatori si aspettano un numero o undefined; NaN/null romperebbe l'ordinamento).
  if (C && C.isEncrypted(out.priority)) {
    if (!priv) {
      // Nessuna chiave: non possiamo decifrare. Lascia il ciphertext così com'è;
      // il chiamante deve sapere che priority non è disponibile.
      // (Non sostituiamo col placeholder perché priorityOf() fa Number() e NaN è ok.)
    } else {
      try {
        const plain = await C.decrypt(out.priority, priv);
        const num = parseInt(plain, 10);
        out.priority = Number.isInteger(num) ? num : 0;
      } catch (e) {
        console.warn('[decrypt-feedback-fields] decifratura campo "priority" fallita:', e?.message || e);
        // In caso di errore lascia il ciphertext: meglio che un numero inventato.
      }
    }
  }
  // Se non è cifrato (numero in chiaro o undefined): lascia invariato.

  // S1.F2.4: il campo `pipeline` (scritto dal backend di sicurezza sul documento
  // PUBBLICO) è cifrato come un'unica stringa FENC1: che racchiude l'INTERO
  // oggetto pipeline serializzato in JSON. Decifralo e re-idratalo a oggetto, così
  // chi legge `fb.pipeline.action` ecc. lo trova invariato. Casi: assente o già
  // oggetto → invariato; FENC1: senza chiave → lascia la stringa (no crash);
  // errore di parse → lascia com'è.
  if (C && C.isEncrypted(out.pipeline) && priv) {
    try {
      out.pipeline = JSON.parse(await C.decrypt(out.pipeline, priv));
    } catch (e) {
      console.warn('[decrypt-feedback-fields] decifratura/parse del pipeline fallita:', e?.message || e);
    }
  }
  return out;
}

/**
 * Un campo cifrato che contiene JSON (la scheda di un feedback, #1785), in chiaro e già letto: null se manca, non si
 * apre o non è JSON. Senza chiave null: chi chiama lo dice, non inventa.
 */
export async function decryptJsonField(v, privKey) {
  if (typeof v !== 'string' || !v) return null;
  loadCrypto();
  const C = globalThis.SN_FEEDBACK_CRYPTO;
  try {
    if (!C || !C.isEncrypted(v)) return JSON.parse(v);
    const priv = privKey || readPrivKey();
    return priv ? JSON.parse(await C.decrypt(v, priv)) : null;
  } catch (_) {
    return null;
  }
}

/**
 * I byte di un allegato, in chiaro: quelli cifrati si aprono con la stessa chiave dei campi, gli altri passano.
 * Lancia se sono cifrati e la chiave manca o non li apre: un allegato illeggibile si dice, non si inventa.
 * @param {Uint8Array} bytes
 * @param {string} [privKey]
 * @returns {Promise<Uint8Array>}
 */
export async function decryptAttachmentBytes(bytes, privKey) {
  loadCrypto();
  const C = globalThis.SN_FEEDBACK_CRYPTO;
  if (!C || !C.isEncryptedBytes || !C.isEncryptedBytes(bytes)) return bytes;
  const priv = privKey || readPrivKey();
  if (!priv) throw new Error('allegato cifrato, ma la chiave privata non è configurata');
  return C.decryptBytes(bytes, priv);
}

/**
 * Comodità: decifra un array di feedback in parallelo.
 * @param {object[]} feedbacks
 * @param {string}   [privKey]
 * @returns {Promise<object[]>}
 */
export async function decryptFeedbackList(feedbacks, privKey) {
  if (!Array.isArray(feedbacks)) return feedbacks;
  return Promise.all(feedbacks.map((fb) => decryptFeedbackFields(fb, privKey)));
}
