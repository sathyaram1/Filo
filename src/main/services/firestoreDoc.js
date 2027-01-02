// I documenti Firestore per REST: conversione dei valori e una lettura che dice com'è andata (#679), col motivo del
// fallimento in elenco chiuso (#3305). Non sa cosa c'è nei documenti: quello lo sa src/main/services/defaultsStore.js.

'use strict';

require('../../shared/configModelli.js');
require('../../shared/firestoreValori.js');
require('../../shared/manutenzione.js');

const { firebaseApiKey: API_KEY, firebaseProjectId } = require('../auth/config');
const { toFsValue, fromFsValue, fsDocToObject } = globalThis.SN_FIRESTORE_VALORI;
const FIRESTORE_BASE = require('../variabiliDiProva').variabileDiProva('FILO_FIRESTORE_BASE')
  || globalThis.SN_FIRESTORE_VALORI.base(firebaseProjectId);
globalThis.SN_MANUTENZIONE.usa({ base: FIRESTORE_BASE, chiave: API_KEY });

const TIMEOUT_LETTURA_MS = 8000;
let timeoutLetturaMs = TIMEOUT_LETTURA_MS;

// La rete del sistema (proxy e certificati di Windows e macOS), per quando quella di Node non passa: dove un antivirus
// o una rete aziendale ispeziona il traffico il browser funziona e il fetch di Node no (#3305).
function netDiSistema() {
  try {
    const { app, net } = require('electron');
    if (app && typeof app.isReady === 'function' && app.isReady() && net && typeof net.fetch === 'function') return (u, o) => net.fetch(u, o);
  } catch (_) { /* fuori da Electron */ }
  return null;
}
let ripiego = netDiSistema;

// Con la rete lenta una lettura senza tetto teneva ferme le pagine e la prima risposta (#1094).
async function conTetto(fare, url, headers) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  let tetto = null;
  try {
    const res = await Promise.race([
      fare(url, ctrl ? { headers, signal: ctrl.signal } : { headers }),
      new Promise((_, rifiuta) => {
        tetto = setTimeout(() => {
          try { ctrl && ctrl.abort(); } catch (_) {}
          rifiuta(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }));
        }, timeoutLetturaMs);
      }),
    ]);
    return { res };
  } catch (e) {
    return { motivo: globalThis.SN_CONFIG_MODELLI.motivoDaErrore(e) };
  } finally {
    if (tetto) clearTimeout(tetto);
  }
}

async function chiedi(url, headers) {
  const node = await conTetto((u, o) => fetch(u, o), url, headers);
  if (node.res) return node;
  // Solo un guasto di rete o di certificato: dopo un tempo scaduto un secondo tentativo raddoppiava l'attesa di ogni lettura.
  if (node.motivo === 'tempo') return node;
  const sistema = ripiego && ripiego();
  if (!sistema) return node;
  const via = await conTetto(sistema, url, headers);
  return via.res ? { res: via.res, viaSistema: true, motivoNode: node.motivo } : via;
}

// Legge un documento DICENDO com'è andata, non solo cosa ha portato (#679).
// «Non esiste» e «non ti riguarda» sono risposte definitive del server; «non
// ho potuto chiedere» no, e chi tiene una copia in memoria deve distinguerle.
// `tokenMancato`: chi usa Filo è dentro ma la sessione non ha dato il token, e
// il «non ti riguarda» detto a un anonimo non parla di lui (#679.2).
// `pubblico`: documento a lettura pubblica, chiesto senza token; un rifiuto lì è un guasto, mai una risposta (#3305).
// `campi`: solo questi percorsi del documento (la maschera di Firestore), per non scaricare il resto a ogni giro.
async function leggiDoc(docPath, idToken, { tokenMancato = false, campi = null, pubblico = false } = {}) {
  const CM = globalThis.SN_CONFIG_MODELLI;
  const maschera = Array.isArray(campi) ? campi.map((c) => `&mask.fieldPaths=${encodeURIComponent(c)}`).join('') : '';
  const url = `${FIRESTORE_BASE}/${docPath}?key=${API_KEY}${maschera}`;
  const headers = {};
  if (idToken && !pubblico) headers.Authorization = `Bearer ${idToken}`;
  const esito = await chiedi(url, headers);
  if (!esito.res) return { risposto: false, doc: null, motivo: esito.motivo };
  const { res } = esito;
  const via = esito.viaSistema ? { viaSistema: true, motivoNode: esito.motivoNode } : {};
  // A database cancellato, o nato vuoto e non ancora riempito, manca ogni documento: «non c'è» non è una scelta
  // dell'owner (#2825.1), e chi ha una copia se la tiene.
  if (res.status === 404) {
    return await globalThis.SN_MANUTENZIONE.attiva()
      ? { risposto: false, doc: null, motivo: 'manutenzione', ...via }
      : { risposto: true, doc: {}, ...via };
  }
  if (res.status === 401 || res.status === 403) {
    return { risposto: !tokenMancato && !pubblico, doc: null, motivo: CM.motivoDaRisposta(res.status), ...via };
  }
  if (!res.ok) return { risposto: false, doc: null, motivo: CM.motivoDaRisposta(res.status), ...via };
  try {
    const json = await res.json();
    return { risposto: true, doc: fsDocToObject(json), ...via };
  } catch (_) {
    return { risposto: false, doc: null, motivo: 'formato', ...via };
  }
}

module.exports = {
  FIRESTORE_BASE, API_KEY, TIMEOUT_LETTURA_MS, toFsValue, fromFsValue, fsDocToObject, leggiDoc,
  _setTimeoutLettura: (ms) => { timeoutLetturaMs = Number.isFinite(ms) && ms > 0 ? ms : TIMEOUT_LETTURA_MS; },
  // Solo i test: la rete del sistema finta, o null per farne senza.
  _setRipiego: (fn) => { ripiego = fn === undefined ? netDiSistema : (typeof fn === 'function' ? () => fn : null); },
};
