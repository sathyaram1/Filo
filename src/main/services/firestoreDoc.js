// I documenti Firestore per REST: conversione dei valori e una lettura che dice com'è andata (#679), col motivo del
// fallimento in elenco chiuso (#3305). Non sa cosa c'è nei documenti: quello lo sa src/main/services/defaultsStore.js.

'use strict';

require('../../shared/configModelli.js');

const PROJECT_ID = 'filo-8b9cb';
const API_KEY = 'AIzaSyDN_fpshLW_K78QLV0MMiX1gd-OfO7x-CY'; // pubblica per design
const FIRESTORE_BASE = require('../variabiliDiProva').variabileDiProva('FILO_FIRESTORE_BASE')
  || `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

const TIMEOUT_LETTURA_MS = 8000;
let timeoutLetturaMs = TIMEOUT_LETTURA_MS;

function toFsValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') {
    return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  }
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFsValue) } };
  if (typeof v === 'object') {
    const fields = {};
    for (const [k, vv] of Object.entries(v)) fields[k] = toFsValue(vv);
    return { mapValue: { fields } };
  }
  return { stringValue: String(v) };
}

function fromFsValue(val) {
  if (!val) return null;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return val.doubleValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) return (val.arrayValue.values || []).map(fromFsValue);
  if ('mapValue' in val) {
    const out = {};
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) out[k] = fromFsValue(v);
    return out;
  }
  return null;
}

function fsDocToObject(doc) {
  const out = {};
  for (const [k, v] of Object.entries((doc && doc.fields) || {})) out[k] = fromFsValue(v);
  return out;
}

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
  if (res.status === 404) return { risposto: true, doc: {}, ...via };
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
