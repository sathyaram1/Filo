// I bilanci del giro di verifica locale (uno per livello), letti dal server con l'identità dell'owner: nessun default.
// Li usa scripts/verify-local.mjs, che li riesporta.

import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Le regole del giro le stesse del server (fonte unica), lette dal progetto accanto a questo file.
const require = createRequire(import.meta.url);
const SHARED = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'shared');
require(resolve(SHARED, 'feedbackTransitions.js'));
require(resolve(SHARED, 'consegna.js'));
const CAP_KEYS = (globalThis.SN_FB_TRANSITIONS && globalThis.SN_FB_TRANSITIONS.VERIFIER_CAP_KEYS) || ['cap3', 'cap2', 'cap1'];

// Fino al 2026-09-16 lo script ragionava con un default scritto nel codice mentre l'owner in dashboard aveva altri
// numeri. Decisione dell'owner: i bilanci si leggono da `config/routines` (Gestione → Automazioni) col token admin
// (FILO_ADMIN_REFRESH_TOKEN, in tests/agent/.env del checkout principale), e senza ci si ferma dicendo cosa manca.
// `FILO_ROUTINE_CONFIG_URL` e `FILO_ADMIN_ID_TOKEN` esistono per i controlli (un server finto, un token già coniato).
export const SENZA_TOKEN_MSG = `Manca FILO_ADMIN_REFRESH_TOKEN: i bilanci del giro (${CAP_KEYS.join('/')}) si leggono dal server con l'identità dell'owner. `
  + 'Mettilo in tests/agent/.env del checkout principale (riga FILO_ADMIN_REFRESH_TOKEN=…, lo genera `node scripts/admin-login.mjs`) '
  + 'oppure esportalo nell\'ambiente. Senza, la verifica non parte: non c\'è un default.';

/** Il numero di un campo Firestore (integerValue/doubleValue/stringValue numerica), o NaN. PURA. */
export function numeroFirestore(campo) {
  if (!campo || typeof campo !== 'object') return NaN;
  const raw = campo.integerValue != null ? campo.integerValue
    : campo.doubleValue != null ? campo.doubleValue
      : campo.stringValue;
  if (raw === undefined || raw === null || String(raw).trim() === '') return NaN;
  return Number(raw);
}

/**
 * I bilanci come stanno nel documento del server, uno per livello. Lancia con
 * un messaggio che dice cosa manca; mai un numero al posto di quello dell'owner.
 * @returns {Promise<{cap3:number, cap2:number, cap1:number, fixInstructions:string, parteLocale:string}>}
 */
export async function leggiBilanciDalServer({
  fetchImpl = fetch, env = process.env, trovaRefresh = null, copiaDir = null, now = Date.now(),
} = {}) {
  const fa = await import('./firestore-auth.mjs');
  // Il token si pretende SEMPRE, anche quando la copia risparmia la lettura: i
  // bilanci del giro sono dell'owner, e «manca il token» resta un rifiuto, non
  // un caso in cui si tira avanti con dei numeri trovati in giro.
  const idTokenPronto = String(env.FILO_ADMIN_ID_TOKEN || '').trim();
  const refresh = idTokenPronto ? '' : (env.FILO_ADMIN_REFRESH_TOKEN || (trovaRefresh || fa.findAdminRefreshToken)());
  if (!idTokenPronto && !refresh) throw new Error(SENZA_TOKEN_MSG);
  const url = env.FILO_ROUTINE_CONFIG_URL || `${fa.FIRESTORE_BASE}/config/routines?key=${fa.FIREBASE_API_KEY}`;
  // Lo stesso documento che legge dispatch, e lo leggevano entrambi a ogni
  // invocazione: UNA copia da un minuto, la stessa per tutti e due (#680).
  const copia = await import('./config-routine-copia.mjs');
  const attiva = copia.copiaAttiva(env);
  const pronta = attiva ? copia.campiDaCopia(url, { now, dir: copiaDir }) : null;
  if (pronta) return bilanciDaCampi(pronta.fields);
  const idToken = idTokenPronto || await fa.mintIdToken(refresh);
  const { fetchRitentato, descriviErroreDiRete } = await import('./rete.mjs');
  let res;
  try {
    res = await fetchRitentato(url, { headers: { Authorization: `Bearer ${idToken}` } }, { fetchImpl });
  } catch (e) {
    throw new Error(`config/routines non letto dal server (rete: ${descriviErroreDiRete(e)}). Senza i bilanci la verifica non parte.`);
  }
  if (res.status === 404) {
    throw new Error('config/routines non esiste sul server: l\'owner deve salvare i bilanci in Gestione → Automazioni. Non c\'è un default.');
  }
  if (!res.ok) {
    const testo = await res.text().catch(() => '');
    throw new Error(`config/routines non letto dal server (HTTP ${res.status}): ${testo.slice(0, 200)}. Senza i bilanci la verifica non parte.`);
  }
  const json = await res.json();
  const fields = (json && json.fields) || {};
  if (attiva) copia.salvaCampiInCopia(url, fields, { now, dir: copiaDir });
  return bilanciDaCampi(fields);
}

/**
 * I bilanci dai campi Firestore, che arrivino dal server o dalla copia: una
 * strada sola, o le due diverrebbero due regole. Lancia con un messaggio che
 * dice cosa manca; mai un numero al posto di quello dell'owner. PURA.
 */
export function bilanciDaCampi(fields) {
  const out = { fixInstructions: '' };
  const mancanti = [];
  for (const k of CAP_KEYS) {
    const n = numeroFirestore(fields[k]);
    if (Number.isFinite(n)) out[k] = n; else mancanti.push(k);
  }
  if (mancanti.length) {
    throw new Error(`config/routines sul server non ha ${mancanti.join(', ')}: l'owner li imposta in Gestione → Automazioni (un numero, 0 compreso), poi si riprova. Non c'è un default.`);
  }
  if (fields.fixInstructions && typeof fields.fixInstructions.stringValue === 'string') out.fixInstructions = fields.fixInstructions.stringValue;
  // Un giro locale non ha una consegna con la classe: segue quella dell'irreparabile, il percorso di oggi (#2506).
  const C = globalThis.SN_CONSEGNA;
  const classi = fields[C.CAMPO_CLASSI] && fields[C.CAMPO_CLASSI].mapValue && fields[C.CAMPO_CLASSI].mapValue.fields;
  const irr = classi && classi.irreparabile && classi.irreparabile.mapValue && classi.irreparabile.mapValue.fields;
  const parte = irr && irr.parte && typeof irr.parte.stringValue === 'string' ? irr.parte.stringValue : undefined;
  out.parteLocale = C.regolaDelGiro({ irreparabile: { parte } }, '', {}).parte;
  return out;
}

/** Una riga per chi guarda lo schermo. PURA. */
export function bilanciText(caps) {
  return `Bilanci del giro (dal server, config/routines): ${CAP_KEYS.map((k) => `${k} ${caps[k]}`).join(' · ')}`;
}
