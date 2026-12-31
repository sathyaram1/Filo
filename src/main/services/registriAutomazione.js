// Ciò che il server scrive in config/automation e l'app legge soltanto: il registro dei worker e i giudici fermi.
// Le manopole dello stesso documento, che l'owner scrive, stanno in src/main/services/defaultsStore.js.

'use strict';

const { leggiDoc } = require('./firestoreDoc');

const AUTOMATION_DOC = 'config/automation';

// Le esecuzioni di scripts/dispatch.mjs, le più recenti prima; documento assente o illeggibile vale lista vuota.
// `severo`: una lettura fallita lancia invece di valere «registro vuoto» (il giro
// della Gestione deve distinguere «non lo so» da «niente di nuovo», #676.1).
async function getWorkerLog(idToken, { severo = false } = {}) {
  // Il giro della Gestione lo chiede ogni minuto: il resto del documento (bilanci, manopole) non serve (#2470).
  const letto = await leggiDoc(AUTOMATION_DOC, idToken, { campi: ['workerLog'] });
  if (severo && (!letto.risposto || !letto.doc)) throw new Error('registro dei worker non letto');
  const doc = letto.doc;
  const raw = doc && Array.isArray(doc.workerLog) ? doc.workerLog : [];
  return raw
    .filter((e) => e && typeof e === 'object')
    .map((e) => Object.assign({
      role: typeof e.role === 'string' ? e.role : '',
      startedAt: typeof e.startedAt === 'string' ? e.startedAt : '',
      num: e.num == null ? '' : String(e.num),
    // Il motivo del lancio (#532): il rebase dopo un conflitto non si legge come una correzione.
    }, typeof e.motivo === 'string' && e.motivo.trim() ? { motivo: e.motivo.trim().slice(0, 40) } : {}))
    .sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
}

// Lo stato dei giudici fermi (#906) che il server scrive in config/automation: { risposto, raw }. Il campo assente con
// la lettura riuscita vuol dire «giudici a posto»; una lettura non riuscita non dice niente (services/giudiciFermi.js).
async function getGiudiciFermi(idToken) {
  const campi = ['causa', 'da', 'ultimoErrore', 'inAttesa'].map((c) => `giudiciFermi.${c}`);
  const letto = await leggiDoc(AUTOMATION_DOC, idToken, { campi });
  return { risposto: letto.risposto && !!letto.doc, raw: (letto.doc && letto.doc.giudiciFermi) || null };
}

module.exports = { getWorkerLog, getGiudiciFermi };
