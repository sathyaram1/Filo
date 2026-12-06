// Il pavimento della privacy del cancello dei modelli (shared/pavimento.js) in un thread, perché la prima lettura (mezzo
// secondo di espressioni da compilare) non fermi finestre e schede (#2844). Toglie quello che toglierebbe il pavimento;
// senza risposta lo fa il processo principale. Prove: tests/unit/pavimentoIsolato.test.mjs.

'use strict';

const { Worker } = require('node:worker_threads');

const MODULO = require.resolve('../../shared/pavimento.js');
// Un contesto da qualche MB si legge in pochi secondi: oltre, il thread è fermo e risponde il processo principale.
const TEMPO_MAX_MS = 30_000;
const MEMORIA_MB = 512;
// V8 compila un'espressione a parte per i testi a un byte e per quelli a due (una «’» basta), e la ricompila veloce al
// secondo uso: il thread passa da tutte e due le strade prima della prima domanda.
const PROVE = [
  'Il codice del mio telefono è 4829, la password del portale è Mela77 e la carta 4111 1111 1111 1111 scade il 12/27.',
  'Quello del mio pc è 5512 e l’IBAN non c’è: password = hunter22, “pin” 1234, token sk-abc123def456ghi789.',
];

const CORPO_THREAD = `
const { parentPort, workerData } = require('node:worker_threads');
const P = require(workerData.modulo);
for (let i = 0; i < 2; i++) for (const s of workerData.prove) { try { P.oscura(s); } catch (_) {} }
parentPort.on('message', ({ id, testi }) => {
  let fuori = null;
  try { fuori = testi.map((s) => { const x = P.oscura(s); return x === s ? null : x; }); } catch (_) { fuori = null; }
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
function nelThread(testi) {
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
    try { w.postMessage({ id, testi }); } catch (_) { attese.delete(id); clearTimeout(timer); resolve(null); }
  });
}

const pavimento = () => globalThis.SN_PAVIMENTO || require(MODULO);

// Come SN_PAVIMENTO.oscuraTutto (stesso oggetto se non c'è niente da togliere), senza tenere il processo principale.
// `thread` lo cambiano solo le prove.
async function oscuraTutto(valore, { thread = nelThread } = {}) {
  const P = pavimento();
  const testi = new Set();
  P.oscuraTutto(valore, (s) => { if (s) testi.add(s); return s; });
  if (!testi.size) return valore;
  const elenco = [...testi];
  let fuori = null;
  try { fuori = await thread(elenco); } catch (_) { fuori = null; }
  const buona = Array.isArray(fuori) && fuori.length === elenco.length && fuori.every((x) => x === null || typeof x === 'string');
  if (!buona) return P.oscuraTutto(valore);
  const mappa = new Map();
  elenco.forEach((s, i) => { if (fuori[i] !== null) mappa.set(s, fuori[i]); });
  if (!mappa.size) return valore;
  return P.oscuraTutto(valore, (s) => (mappa.has(s) ? mappa.get(s) : s));
}

module.exports = { oscuraTutto, TEMPO_MAX_MS, _nelThread: nelThread };
