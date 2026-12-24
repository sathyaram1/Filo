// Le chiamate alle API di Google coi tentativi e il token rinnovato, per gli strumenti del database (`npm run db:*`).
// Non decide cosa si può chiedere: chi legge soltanto mette il suo guardiano (scripts/conta-documenti.mjs).
// Prove: tests/unit/contaDocumenti.test.mjs e tests/unit/traslocoDatabase.test.mjs.

import './freno-letture.mjs';
import '../../src/shared/manutenzioneRegole.js';
import { fetchRitentato } from './rete.mjs';

export const FIRESTORE_V1 = 'https://firestore.googleapis.com/v1';
const RITENTABILI = new Set([429, 500, 502, 503, 504]);
const ATTESE_MS = [1000, 2000, 4000, 8000, 16000];
export const attesaVera = (ms) => new Promise((r) => setTimeout(r, ms));

export function messaggioGoogle(testo) {
  try {
    const e = JSON.parse(testo).error || {};
    return [e.status, e.message].filter(Boolean).join(': ');
  } catch (_) {
    return String(testo || '').trim().slice(0, 300);
  }
}

function erroreHttp(status, testo, { progetto, database }) {
  const detto = messaggioGoogle(testo);
  const coda = detto ? ` Risposta: ${detto}` : '';
  const con = (frase) => Object.assign(new Error(`${frase}${coda}`), { status, testo });
  if (status === 401) return con('Google non riconosce le credenziali di gcloud (401): accedi di nuovo con «gcloud auth login» e rilancia.');
  if (status === 403) {
    return con(`Google ha detto no (403) sul progetto ${progetto}: l'account attivo di gcloud non può farlo, `
      + `o l'API lì non è attiva. «gcloud auth list» dice quale account è attivo.`);
  }
  if (status === 404 && database) return con(`il database ${database} del progetto ${progetto} non esiste (404).`);
  return con(`Google ha risposto ${status}.`);
}

/** Il database che non c'è (cancellato, o non ancora ricreato), non un documento o una risorsa che manca. PURA. */
export function databaseMancante(e) {
  return !!e && globalThis.SN_MANUTENZIONE_REGOLE.senzaDatabase(e.status, e.testo);
}

/** `chiedi(metodo, url, corpo)` → il JSON della risposta, o un errore con `status`. `token({ nuovo })` dà il bearer. */
export function clienteGoogle({ progetto, database = '', token, fetchImpl = fetch, attendi = attesaVera }) {
  let bearer = '';
  return async function chiedi(metodo, url, corpo) {
    const init = { method: metodo };
    if (corpo !== undefined) init.body = JSON.stringify(corpo);
    let rinnovato = false;
    for (let tentativo = 0; ; tentativo++) {
      if (!bearer) bearer = await token({ nuovo: rinnovato });
      // Con le credenziali di una persona alcune API vogliono sapere a quale progetto addebitare la quota.
      init.headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}`, 'x-goog-user-project': progetto };
      const res = await fetchRitentato(url, init, { fetchImpl });
      if (res.ok) return res.json();
      const testo = await res.text().catch(() => '');
      // Un giro lungo può durare più del token (un'ora): se ne chiede uno nuovo, una volta.
      if (res.status === 401 && !rinnovato) { rinnovato = true; bearer = ''; continue; }
      if (RITENTABILI.has(res.status) && tentativo < ATTESE_MS.length) { await attendi(ATTESE_MS[tentativo]); continue; }
      throw erroreHttp(res.status, testo, { progetto, database });
    }
  };
}
