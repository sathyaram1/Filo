// La decifratura dei campi di un feedback per la Gestione dell'owner: la privata resta nel main, il renderer vede il
// chiaro. Non legge né scrive Firestore. Prove: tests/unit/decifraFeedback.test.mjs.
'use strict';

const { getPrivateKey } = require('./chiaveFeedback');

// Campi FENC1: i valori in chiaro passano invariati, senza chiave restano un placeholder.
// `statusPublic` resta in chiaro; la revisione dell'owner viaggia cifrata (#476).
const TEXT_FIELDS_TO_DECRYPT = ['text', 'url', 'name', 'title', 'notes', 'reviewComment', 'reviewDecision', 'reviewedAt', 'status', 'clientId', 'diagnosi'];
const PLACEHOLDER_NO_KEY = '[cifrato — chiave privata non configurata]';
// I testi dei livelli 3 e 4 stanno nella stessa busta delle note, con la chiave dell'owner.
const LIVELLI_CON_TESTO = ['l3', 'l4'];

/** Le buste di un feedback come [percorso, stringa cifrata]: l'elenco dei posti cifrati sta qui e solo qui. */
function bustaDi(fields) {
  const C = globalThis.SN_FEEDBACK_CRYPTO;
  const out = [];
  if (!C || !fields || typeof fields !== 'object') return out;
  for (const f of TEXT_FIELDS_TO_DECRYPT) if (C.isEncrypted(fields[f])) out.push([f, fields[f]]);
  if (C.isEncrypted(fields.pipeline)) out.push(['pipeline', fields.pipeline]);
  const l = fields.livelli;
  if (l && typeof l === 'object') {
    for (const k of LIVELLI_CON_TESTO) if (l[k] && typeof l[k] === 'object' && C.isEncrypted(l[k].testo)) out.push([`livelli.${k}.testo`, l[k].testo]);
  }
  const c = fields.consegna;
  if (c && typeof c === 'object' && C.isEncrypted(c.testo)) out.push(['consegna.testo', c.testo]);
  if (C.isEncrypted(fields.priority)) out.push(['priority', fields.priority]);
  return out;
}

// `pipeline` è cifrato come UNA stringa con dentro tutto l'oggetto: va decifrato prima del
// render. Senza chiave resta la stringa cifrata: nessun crash.
async function decryptPipelineField(out, C, priv, apri) {
  const p = out.pipeline;
  if (!C.isEncrypted(p)) return;
  if (!priv) return; // senza chiave: lascia la stringa cifrata (no crash)
  try {
    out.pipeline = JSON.parse(await apri(p));
  } catch (e) {
    console.warn('[auth] decifratura/parse del pipeline fallita:', e?.message || e);
    // I lettori gestiscono un `pipeline` non-oggetto come "nessun blocco", senza crashare.
  }
}

// La mappa si copia prima di scriverci: il documento del chiamante non si muta.
async function decryptLivelliFields(out, C, priv, apri) {
  const l = out.livelli;
  if (!l || typeof l !== 'object') return;
  const copia = { ...l };
  let toccato = false;
  for (const k of LIVELLI_CON_TESTO) {
    const voce = copia[k];
    if (!voce || typeof voce !== 'object') continue;
    if (!C.isEncrypted(voce.testo)) continue;
    if (!priv) { copia[k] = { ...voce, testo: PLACEHOLDER_NO_KEY }; toccato = true; continue; }
    try {
      copia[k] = { ...voce, testo: await apri(voce.testo) };
    } catch (e) {
      console.warn(`[auth] decifratura di livelli.${k}.testo fallita:`, e?.message || e);
      copia[k] = { ...voce, testo: PLACEHOLDER_NO_KEY };
    }
    toccato = true;
  }
  if (toccato) out.livelli = copia;
}

// La consegna con la prova accanto (#2505): classe e conti in chiaro, tabella, elementi e motivo nella busta dell'owner.
async function decryptConsegnaField(out, C, priv, apri) {
  const c = out.consegna;
  if (!c || typeof c !== 'object' || !C.isEncrypted(c.testo)) return;
  const { testo, ...resto } = c;
  let dettaglio = null;
  if (priv) {
    try { dettaglio = JSON.parse(await apri(testo)); } catch (e) {
      console.warn('[auth] decifratura di consegna.testo fallita:', e?.message || e);
    }
  }
  out.consegna = { ...resto, dettaglio };
}

// `privKey` opzionale: il batch della dashboard la legge una volta per tutti i documenti,
// invece di rileggerla dal disco 500 volte per una lista.
// `apri` (stringa cifrata → chiaro): chi ha già aperto le buste altrove (la copia della Gestione, il thread) le passa
// qui, e i campi si ricompongono con le stesse regole.
async function decryptFeedbackObject(fields, privKey, { apri = null } = {}) {
  const C = globalThis.SN_FEEDBACK_CRYPTO;
  if (!C) return fields; // modulo non caricato: passthrough

  const priv = privKey !== undefined ? privKey : await getPrivateKey();
  const apriUna = apri || ((v) => C.decrypt(v, priv));
  const out = { ...fields };
  for (const f of TEXT_FIELDS_TO_DECRYPT) {
    const v = out[f];
    if (!C.isEncrypted(v)) continue;
    if (!priv) { out[f] = PLACEHOLDER_NO_KEY; continue; }
    try {
      const plain = await apriUna(v);
      // Qui si toglie l'imbottitura dello status, o la dashboard non riconosce più nessuno stato.
      // Regola dell'imbottitura: vedi shared/feedbackTransitions.js.
      out[f] = f === 'status' ? plain.trim() : plain;
    } catch (e) {
      console.warn(`[auth] decifratura campo "${f}" fallita:`, e?.message || e);
      out[f] = PLACEHOLDER_NO_KEY;
    }
  }
  await decryptPipelineField(out, C, priv, apriUna);
  await decryptLivelliFields(out, C, priv, apriUna);
  await decryptConsegnaField(out, C, priv, apriUna);

  // `priority` è un intero, non testo: logica dedicata. Se è già un numero resta invariato.
  if (C.isEncrypted(out.priority)) {
    if (priv) {
      try {
        const plain = await apriUna(out.priority);
        const num = parseInt(plain, 10);
        out.priority = Number.isInteger(num) ? num : 0;
      } catch (e) {
        console.warn('[auth] decifratura campo "priority" fallita:', e?.message || e);
        // lascia il ciphertext: priorityOf() fa Number() → NaN → 0 (safe)
      }
    }
  }

  return out;
}

module.exports = { decryptFeedbackObject, bustaDi, TEXT_FIELDS_TO_DECRYPT, PLACEHOLDER_NO_KEY };
