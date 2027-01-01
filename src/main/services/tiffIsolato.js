// Le TIFF del nome sensato aperte in un thread a parte (#1829): una scansione A4 a 600 punti dura secondi, e sul thread
// principale fermerebbe tutte le finestre. Il lettore è immagineTiff.js; qui ci sono solo il thread e il suo tempo.

'use strict';

const { Worker } = require('node:worker_threads');
const { rimpicciolisci, comeTesto } = require('./threadImmagini');

const TEMPO_MAX_MS = 30_000;

let codice = '';
function codiceThread() {
  if (!codice) {
    const ccitt = comeTesto(require.resolve('./ccitt'));
    codice = `const { parentPort } = require('node:worker_threads');
const T = ${comeTesto(require.resolve('./immagineTiff'), { './ccitt': ccitt })};
${rimpicciolisci.toString()}
parentPort.once('message', ({ byte, lato }) => {
  const px = T.leggi(Buffer.from(byte.buffer, byte.byteOffset, byte.byteLength));
  parentPort.postMessage(px.data ? rimpicciolisci(px.width, px.height, px.channels, px.data, lato) : px);
});`;
  }
  return codice;
}

function apri(buf, lato) {
  return new Promise((ok) => {
    const w = new Worker(codiceThread(), { eval: true });
    const fine = (r) => { clearTimeout(timer); ok(r); w.terminate().catch(() => {}); };
    const timer = setTimeout(() => fine({ errore: 'ci mette troppo ad aprirsi' }), TEMPO_MAX_MS);
    w.on('message', fine);
    w.on('error', (e) => { console.warn('[Filo nomi] TIFF non aperta:', (e && e.message) || e); fine({ errore: 'è rovinata' }); });
    w.on('exit', () => fine({ errore: 'è rovinata' }));
    // Dopo gli ascoltatori: aggiungerli riaggancia il thread al ciclo e Filo non uscirebbe più.
    w.unref();
    const copia = new Uint8Array(buf);
    w.postMessage({ byte: copia, lato }, [copia.buffer]);
  });
}

// Una alla volta: aperta, una scansione grande occupa centinaia di MB, e una cartella ne porta molte insieme.
let coda = Promise.resolve();
// Quello che dà immagineTiff.leggi, coi pixel già ridotti a `lato` sul lato lungo.
function leggi(buf, lato) {
  const mia = coda.then(() => apri(buf, lato));
  coda = mia;
  return mia;
}

module.exports = { leggi };
