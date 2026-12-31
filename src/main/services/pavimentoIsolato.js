// Le letture dei dati riservati (lettureDelPavimento.js) in un thread, perché la prima (mezzo secondo di espressioni da
// compilare) e quelle di un testo lungo non fermino finestre e schede (#2844, #2926). Se il thread non risponde legge il
// processo principale, con le stesse regole. Prove: tests/unit/pavimentoIsolato.test.mjs.

'use strict';

const { Worker } = require('node:worker_threads');

const PAVIMENTO = require.resolve('../../shared/pavimento.js');
const LETTURE = require.resolve('./lettureDelPavimento.js');
const PROVE = require.resolve('./frasiDiProva.js');
// Un contesto da qualche MB si legge in pochi secondi: oltre, il thread è fermo e risponde il processo principale.
const TEMPO_MAX_MS = 30_000;
const MEMORIA_MB = 512;

// Il cancello dei modelli si scalda prima di leggere i messaggi; le altre letture dopo, un pezzo per volta, così una
// domanda arrivata intanto non le aspetta tutte.
const CORPO_THREAD = `
const { parentPort, workerData } = require('node:worker_threads');
const P = require(workerData.pavimento);
const { leggi } = require(workerData.letture);
const { scalda, FRASI, GIRI } = require(workerData.prove);
scalda((s) => leggi('oscura', [s]));
parentPort.on('message', ({ id, lettura, dati, comuni }) => {
  let fuori = null;
  try { P.imparaNomiComuni(comuni); fuori = leggi(lettura, dati); } catch (_) { fuori = null; }
  parentPort.postMessage({ id, fuori });
});
const daScaldare = [];
for (let i = 0; i < GIRI; i++) for (const s of FRASI) {
  daScaldare.push(['uscita', s], ['correttore', { payload: { prima: s, nuovo: '', dopo: '', campo: s, campoDa: 0, sopra: s } }]);
}
(function passo() {
  const x = daScaldare.shift();
  if (!x) return;
  try { leggi(...x); } catch (_) {}
  setImmediate(passo);
})();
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
    w = new Worker(CORPO_THREAD, { eval: true, workerData: { pavimento: PAVIMENTO, letture: LETTURE, prove: PROVE }, resourceLimits: { maxOldGenerationSizeMb: MEMORIA_MB } });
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

// → quello che dà la lettura, o null se il thread non ha risposto.
function nelThread(lettura, dati, comuni = []) {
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
    try { w.postMessage({ id, lettura, dati, comuni }); } catch (_) { attese.delete(id); clearTimeout(timer); resolve(null); }
  });
}

// Acceso dopo l'avvio (main.js), così la prima chiamata a un modello non aspetta che le regole si compilino.
// Risponde quando il cancello è pronto: i messaggi il thread li legge solo dopo.
function prepara() {
  return nelThread('oscura', []);
}

const pavimento = () => globalThis.SN_PAVIMENTO || require(PAVIMENTO);

// Una lettura di lettureDelPavimento.js. `thread` lo cambiano solo le prove, qui e sotto.
async function leggi(lettura, dati, { thread = nelThread } = {}) {
  let fuori = null;
  try { fuori = await thread(lettura, dati); } catch (_) { fuori = null; }
  return fuori === null || fuori === undefined ? require(LETTURE).leggi(lettura, dati) : fuori;
}

// I segreti nel testo che un'azione porterebbe fuori, per SN_ACTION_LEVELS.ingressi (`uscitaLetta`), che da sé
// leggerebbe nel processo principale. Senza risposta lo fa lui, e un guasto lì ferma l'azione.
async function uscitaLetta(action) {
  try {
    const testo = globalThis.SN_ACTION_LEVELS.testoInUscita(action);
    return testo.trim() ? { testo, valori: await leggi('uscita', testo) } : null;
  } catch (_) { return null; }
}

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
  try { fuori = await thread('tratti', testo, comuni); } catch (_) { fuori = null; }
  return Array.isArray(fuori) ? fuori : pavimento().tratti(testo);
}

// Come SN_PAVIMENTO.oscuraTutto (stesso oggetto se non c'è niente da togliere), senza tenere il processo principale.
async function oscuraTutto(valore, { thread = nelThread } = {}) {
  const P = pavimento();
  const testi = new Set();
  P.oscuraTutto(valore, (s) => { if (s) testi.add(s); return s; });
  if (!testi.size) return valore;
  const elenco = [...testi];
  const comuni = await nomiComuniDi(elenco);
  let fuori = null;
  try { fuori = await thread('oscura', elenco, comuni); } catch (_) { fuori = null; }
  const buona = Array.isArray(fuori) && fuori.length === elenco.length && fuori.every((x) => x === null || typeof x === 'string');
  if (!buona) return P.oscuraTutto(valore, P.oscuraRicordata);
  const mappa = new Map();
  elenco.forEach((s, i) => { if (fuori[i] !== null) mappa.set(s, fuori[i]); });
  if (!mappa.size) return valore;
  return P.oscuraTutto(valore, (s) => (mappa.has(s) ? mappa.get(s) : s));
}

module.exports = { oscuraTutto, tratti, leggi, uscitaLetta, prepara, TEMPO_MAX_MS };
