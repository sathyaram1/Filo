// Il controllo senza modello della rilettura (#1403): testo e allegati di testo letti con le regole del pavimento e del
// guardiano. Gira nel processo a parte (feedbackL0StaticoFiglio.js), perché né un log da 4 MB né la prima lettura delle
// regole fermino finestre e schede (#1403.2, #2844). Prove: tests/unit/feedbackL0Statico.test.mjs.

'use strict';

const path = require('node:path');

// Cinque log da 4 MB si leggono in qualche secondo: oltre, il lettore è fermo e la rilettura vale come saltata.
const TEMPO_MAX_MS = 30_000;
const RIPOSO_MS = 60_000;

// La lettura dei byte è quella del lettore dei documenti: una regola sola per UTF-16 senza firma e tabella di Windows.
function testoDiDataUrl(dataUrl) {
  try {
    if (typeof dataUrl !== 'string') return null;
    const m = /^data:[^,]*?(;base64)?,/i.exec(dataUrl);
    if (!m) return null;
    const corpo = dataUrl.slice(m[0].length);
    return m[1] ? require('./documentRead').decodeText(Buffer.from(corpo, 'base64')) : decodeURIComponent(corpo);
  } catch (_) { return null; }
}

function condiviso(nome, globale) {
  if (!globalThis[globale]) require(path.join(__dirname, '..', '..', 'shared', nome));
  return globalThis[globale];
}

function trovatiIn(g, testo, custoditi) {
  let valori = [];
  let tratti = [];
  try { valori = (g.segretiNelTesto(testo) || []).filter((x) => x && x.valore); } catch (_) {}
  try { valori.push(...(condiviso('pavimento.js', 'SN_PAVIMENTO').trova(testo) || []).filter((x) => x && x.valore)); } catch (_) {}
  try { tratti = g.trattiSegreti(testo, custoditi) || []; } catch (_) {}
  return { valori, tratti };
}

// → { testo: { valori, tratti } | null, allegati: [{ valori, tratti } | null] }. `allegati`: data URL degli allegati
// di testo, null al posto degli altri.
function leggiQui({ testo = '', allegati = [], custoditi = [] } = {}) {
  if (typeof globalThis.self === 'undefined') globalThis.self = globalThis;
  const g = condiviso('guardianoStatico.js', 'SN_GUARDIANO_STATICO');
  const t = String(testo || '');
  return {
    testo: g && t ? trovatiIn(g, t, custoditi) : null,
    allegati: (Array.isArray(allegati) ? allegati : []).map((u) => {
      const s = u == null ? null : testoDiDataUrl(u);
      return g && s != null ? trovatiIn(g, s, custoditi) : null;
    }),
  };
}

let figlio = null;
let senzaFiglio = false;
let prossimo = 1;
const attese = new Map();
let riposo = null;

function abbandona(f) {
  if (figlio === f) figlio = null;
  for (const [id, a] of attese) {
    if (a.f !== f) continue;
    attese.delete(id);
    clearTimeout(a.timer);
    a.resolve(null);
  }
  try { if (f) f.kill(); } catch (_) {}
}

function avvia() {
  let utilityProcess;
  try { ({ utilityProcess } = require('electron')); } catch (_) { utilityProcess = null; }
  if (!utilityProcess || typeof utilityProcess.fork !== 'function') { senzaFiglio = true; return null; }
  try {
    const f = utilityProcess.fork(path.join(__dirname, 'feedbackL0StaticoFiglio.js'), [], { serviceName: 'Filo · rilettura dei feedback' });
    f.on('message', (msg) => {
      const a = msg && attese.get(msg.id);
      if (!a) return;
      attese.delete(msg.id);
      clearTimeout(a.timer);
      a.resolve(msg.r || null);
    });
    f.on('exit', () => abbandona(f));
    return f;
  } catch (_) {
    senzaFiglio = true;
    return null;
  }
}

function programmaRiposo() {
  clearTimeout(riposo);
  riposo = setTimeout(() => {
    if (!attese.size && figlio) abbandona(figlio);
  }, RIPOSO_MS);
  if (riposo.unref) riposo.unref();
}

// Anche un testo di due righe resta fuori dal processo principale: la prima lettura compila le espressioni delle regole,
// mezzo secondo (#2844). Un lettore nuovo le compila con questa prova, prima della domanda vera (id 0: nessuno la aspetta).
const PROVA = 'Il codice del mio telefono è 4829 e la password = hunter22; quello del pc è 5512, l’altra “Mela77”.';
function prepara() {
  if (!senzaFiglio && !figlio) {
    figlio = avvia();
    try { if (figlio) figlio.postMessage({ id: 0, dati: { testo: PROVA, allegati: [`data:text/plain;base64,${Buffer.from(PROVA).toString('base64')}`] } }); } catch (_) {}
  }
  if (figlio) programmaRiposo();
}

// Come leggiQui, o null se il lettore non ha risposto entro TEMPO_MAX_MS. Non rifiuta mai.
async function leggi(dati, { tempoMaxMs = TEMPO_MAX_MS } = {}) {
  prepara();
  if (!figlio) {
    try { return leggiQui(dati); } catch (_) { return null; }
  }
  const f = figlio;
  const id = prossimo++;
  return new Promise((resolve) => {
    const timer = setTimeout(() => { if (attese.has(id)) abbandona(f); }, tempoMaxMs);
    attese.set(id, { resolve, timer, f });
    try { f.postMessage({ id, dati }); } catch (_) { abbandona(f); }
  });
}

module.exports = { leggi, leggiQui, prepara, testoDiDataUrl, TEMPO_MAX_MS };
