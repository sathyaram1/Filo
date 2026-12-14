// Le primitive con cui gli strumenti dell'owner leggono un documento di feedback: valori Firestore, lettura con la
// maschera, stato decifrato. Niente scritture: quelle stanno negli strumenti che le decidono (owner-feedback.mjs).

import { fetchRitentato } from './rete.mjs';
import { FIRESTORE_BASE } from './firestore-auth.mjs';
// La pubblica prima della cifratura (vedi owner-feedback.mjs).
import '../../src/shared/feedbackPublicKey.js';
import '../../src/shared/feedbackCrypto.js';
import '../../src/shared/feedbackStatus.js';

export function toFsValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (Number.isInteger(v)) return { integerValue: String(v) };
  if (typeof v === 'number') return { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFsValue) } };
  if (typeof v === 'object') {
    const fields = {};
    for (const [k, vv] of Object.entries(v)) fields[k] = toFsValue(vv);
    return { mapValue: { fields } };
  }
  throw new Error('tipo non supportato per Firestore value');
}

// `campi`: i soli campi che chi chiama guarda. Senza maschera qui arrivava la
// segnalazione INTERA — testo cifrato, note, allegati — per leggerne due (#680).
export async function getDoc(id, bearer, campi = null) {
  const maschera = (Array.isArray(campi) && campi.length)
    ? `?${campi.map((f) => `mask.fieldPaths=${encodeURIComponent(f)}`).join('&')}` : '';
  const res = await fetchRitentato(`${FIRESTORE_BASE}/feedback/${encodeURIComponent(id)}${maschera}`, {
    headers: { Authorization: `Bearer ${bearer}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`lettura fallita (${res.status}): ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

/**
 * Lo stato ATTUALE, decifrato. È il punto su cui il vecchio automatismo era
 * cieco: senza questo, "la transizione è legale?" non è una domanda a cui si
 * possa rispondere.
 * @returns {Promise<{ from: string, leggibile: boolean }>}
 */
export async function statoAttuale(doc) {
  const CRYPTO = globalThis.SN_FEEDBACK_CRYPTO;
  const grezzo = doc?.fields?.status?.stringValue || '';
  if (!CRYPTO?.isEncrypted?.(grezzo)) return { from: grezzo, leggibile: true };
  try {
    const { decryptFeedbackFields } = await import('./decrypt-feedback-fields.mjs');
    const dec = await decryptFeedbackFields({ _id: doc.name, status: grezzo });
    const from = String(dec.status || '').trim();
    // Il placeholder che l'helper mette quando non riesce a decifrare non è uno
    // stato: fingerlo tale vorrebbe dire validare contro un'invenzione.
    if (!from || !globalThis.SN_FB_STATUS.isCanonical(from)) return { from, leggibile: false };
    return { from, leggibile: true };
  } catch (_) {
    return { from: '', leggibile: false };
  }
}
