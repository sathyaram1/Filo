// Un file a righe JSON che cresce in fondo e ogni tanto si rifà intero: lettura, aggiunta e riscrittura a fette, perché il
// main non resti fermo. Il formato e quando rifarlo li sa chi lo usa (mappaSuDisco, copiaRighe). Prove: quelle dei due.
'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const Disco = require('./scritturaAtomica');

// Quanto dura al più una fetta di lavoro sul thread: mezzo fotogramma.
const FETTA_MS = 8;
const PEZZO = 512 * 1024;
const BOM = Buffer.from([0xEF, 0xBB, 0xBF]);

const respiro = () => new Promise((r) => setImmediate(r));

/** Lascia respirare il thread ogni FETTA_MS: `if (f.scaduta()) await f.pausa()` dentro un ciclo lungo. */
function fetta(ms = FETTA_MS) {
  let da = performance.now();
  return {
    scaduta: () => performance.now() - da > ms,
    pausa: async () => { await respiro(); da = performance.now(); },
  };
}

const riga = (o) => `${JSON.stringify(o)}\n`;

/**
 * Passa ogni riga a `applica(oggetto)`, che torna false se non la capisce. → { byte, guasto } | null se il file non c'è o è
 * vuoto. `guasto`: una riga strappata da un arresto o non capita; un'aggiunta ci si attaccherebbe, quindi va rifatto.
 * Un file che non si lascia leggere lancia.
 */
async function leggi(file, applica) {
  Disco.togliTemporaneiUnaVolta(file);
  const buf = await Disco.leggi(file);
  if (!buf || !buf.length) return null;
  let guasto = buf[buf.length - 1] !== 10;
  const f = fetta();
  for (let i = buf.subarray(0, 3).equals(BOM) ? 3 : 0; i < buf.length;) {
    let fine = buf.indexOf(10, i);
    if (fine < 0) fine = buf.length;
    if (fine > i) {
      let v = null;
      try { v = JSON.parse(buf.toString('utf8', i, fine)); } catch (_) { v = null; }
      if (v === null || applica(v) === false) guasto = true;
    }
    i = fine + 1;
    // eslint-disable-next-line no-await-in-loop
    if (f.scaduta()) await f.pausa();
  }
  return { byte: buf.length, guasto };
}

async function* aPezzi(righe) {
  const f = fetta();
  let pezzo = '';
  for (const r of righe) {
    pezzo += r;
    if (pezzo.length > PEZZO || f.scaduta()) { yield pezzo; pezzo = ''; await f.pausa(); }
  }
  if (pezzo) yield pezzo;
}

/** Il file intero. `righe`: testi già chiusi da `riga`, anche da un generatore. Opzioni di scritturaAtomica.scrivi. */
const riscrivi = (file, righe, opts) => Disco.scrivi(file, aPezzi(righe), opts);

/** In fondo al file. `crea: false`: se il file non c'è più lancia, per chi in fondo mette solo le righe cambiate. */
async function accoda(file, righe, { mode, crea = true } = {}) {
  const fh = await fsp.open(file, crea ? 'a' : fs.constants.O_WRONLY | fs.constants.O_APPEND, mode);
  try {
    for await (const pezzo of aPezzi(righe)) await fh.appendFile(pezzo);
    await fh.sync();
  } finally { await fh.close(); }
}

/** Le scritture di un file, una alla volta. */
function creaFila() {
  let coda = Promise.resolve();
  let inVolo = 0;
  return {
    metti(fn) {
      const p = coda.then(async () => { inVolo++; try { return await fn(); } finally { inVolo--; } });
      coda = p.then(() => {}, () => {});
      return p;
    },
    occupata: () => inVolo > 0,
    finita: () => coda,
  };
}

module.exports = { leggi, riscrivi, accoda, creaFila, riga, fetta, respiro, FETTA_MS };
