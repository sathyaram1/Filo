// Il pavimento della privacy del cancello dei modelli (shared/pavimento.js) in un thread, perché la prima lettura (mezzo
// secondo di espressioni da compilare) non fermi finestre e schede (#2844). Toglie quello che toglierebbe il pavimento;
// senza risposta lo fa il processo principale. Prove: tests/unit/pavimentoIsolato.test.mjs.

'use strict';

const { Worker } = require('node:worker_threads');

const MODULO = require.resolve('../../shared/pavimento.js');
// Un contesto da qualche MB si legge in pochi secondi: oltre, il thread è fermo e risponde il processo principale.
const TEMPO_MAX_MS = 30_000;
const MEMORIA_MB = 512;
const PROVE = require.resolve('./frasiDiProva.js');

const CORPO_THREAD = `
const { parentPort, workerData } = require('node:worker_threads');
const P = require(workerData.modulo);
require(workerData.prove).scalda((s) => P.oscura(s));
parentPort.on('message', ({ id, testi, comuni, tratti }) => {
  let fuori = null;
  try { P.imparaNomiComuni(comuni); fuori = testi.map((s) => { if (tratti) return P.tratti(s); const x = P.oscuraRicordata(s); return x === s ? null : x; }); } catch (_) { fuori = null; }
  parentPort.postMessage({ id, fuori });
});
`;

let thread = null;
let prossimo = 1;
const attese = new Map();

function abbandona(w) {
  if (thread === w) thread = null;
  for (const [id, a] of attese) {
    if (a.w !== w) continue;
    attese.delete(id);
    clearTimeout(a.timer);
    a.resolve(null);
  }
}

function avvia() {
  let w;
  try {
    w = new Worker(CORPO_THREAD, { eval: true, workerData: { modulo: MODULO, prove: PROVE }, resourceLimits: { maxOldGenerationSizeMb: MEMORIA_MB } });
  } catch (_) { return null; }
  w.on('message', ({ id, fuori } = {}) => {
    const a = attese.get(id);
    if (!a) return;
    attese.delete(id);
    clearTimeout(a.timer);
    a.resolve(fuori);
  });
  w.on('error', () => abbandona(w));
  w.on('exit', () => abbandona(w));
  // Dopo gli ascoltatori: aggiungerli riaggancia il thread al ciclo e Filo non uscirebbe più.
  w.unref();
  return w;
}

// → per ogni testo il testo oscurato, o null se resta com'è; null intero se il thread non ha risposto.
function nelThread(testi, comuni = [], { tratti = false } = {}) {
  if (!thread) thread = avvia();
  const w = thread;
  if (!w) return Promise.resolve(null);
  const id = prossimo++;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      abbandona(w);
      w.terminate().catch(() => {});
    }, TEMPO_MAX_MS);
    attese.set(id, { resolve, timer, w });
    try { w.postMessage({ id, testi, comuni, tratti }); } catch (_) { attese.delete(id); clearTimeout(timer); resolve(null); }
  });
}

// Acceso dopo l'avvio (main.js), così la prima chiamata a un modello non aspetta che le regole si compilino.
// Risponde quando il thread ha finito di scaldarsi: i messaggi li legge solo dopo.
function prepara() {
  return nelThread([]);
}

const pavimento = () => globalThis.SN_PAVIMENTO || require(MODULO);

// Le parole accanto a un codice si chiedono prima al dizionario (nomiComuni.js): le impara anche il pavimento di qui,
// che risponde se il thread manca.
async function nomiComuniDi(elenco) {
  const P = pavimento();
  const parole = [...new Set(elenco.flatMap((s) => P.paroleDaRiconoscere(s)))];
  let comuni = [];
  if (parole.length) try { comuni = await require('./nomiComuni').comuni(parole); } catch (_) { comuni = []; }
  P.imparaNomiComuni(comuni);
  return comuni;
}

// Dove il pavimento toglierebbe qualcosa da un testo: [[inizio, fine]].
async function tratti(testo, { thread = nelThread } = {}) {
  const comuni = await nomiComuniDi([testo]);
  let fuori = null;
  try { fuori = await thread([testo], comuni, { tratti: true }); } catch (_) { fuori = null; }
  return Array.isArray(fuori) && Array.isArray(fuori[0]) ? fuori[0] : pavimento().tratti(testo);
}

// Come SN_PAVIMENTO.oscuraTutto (stesso oggetto se non c'è niente da togliere), senza tenere il processo principale.
// `thread` lo cambiano solo le prove.
async function oscuraTutto(valore, { thread = nelThread } = {}) {
  const P = pavimento();
  const testi = new Set();
  P.oscuraTutto(valore, (s) => { if (s) testi.add(s); return s; });
  if (!testi.size) return valore;
  const elenco = [...testi];
  const parole = [...new Set(elenco.flatMap((s) => P.paroleDaRiconoscere(s)))];
  let comuni = [];
  if (parole.length) try { comuni = await require('./nomiComuni').comuni(parole); } catch (_) { comuni = []; }
  P.imparaNomiComuni(comuni);
  let fuori = null;
  try { fuori = await thread(elenco, comuni); } catch (_) { fuori = null; }
  const buona = Array.isArray(fuori) && fuori.length === elenco.length && fuori.every((x) => x === null || typeof x === 'string');
  if (!buona) return P.oscuraTutto(valore, P.oscuraRicordata);
  const mappa = new Map();
  elenco.forEach((s, i) => { if (fuori[i] !== null) mappa.set(s, fuori[i]); });
  if (!mappa.size) return valore;
  return P.oscuraTutto(valore, (s) => (mappa.has(s) ? mappa.get(s) : s));
}

module.exports = { oscuraTutto, prepara, TEMPO_MAX_MS };
