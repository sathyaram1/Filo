// Legge un file di righe un blocco alla volta, senza tenerlo intero in una stringa: un file che cresce in coda può
// superare il tetto di una stringa di V8, e allora non si leggerebbe più (#1525). Non scrive niente.
// Prove: tests/unit/filoOltreLaStringa.test.mjs.

'use strict';

const fs = require('node:fs');

const PASSO = 1 << 20;
const A_CAPO = 10;

// Un Buffer già in memoria, a pezzi che finiscono a fine riga: chi li trasforma non trova una parola spezzata in due.
function* tagliaBlocchi(buf) {
  for (let da = 0; da < buf.length;) {
    const fine = buf.indexOf(A_CAPO, da + PASSO - 1);
    const a = fine === -1 ? buf.length : fine + 1;
    yield buf.subarray(da, a);
    da = a;
  }
}

// `fonte`: il percorso di un file, un Buffer, o l'elenco dei blocchi che questa funzione ha già dato. Ogni blocco è un
// Buffer che finisce a fine riga (l'ultimo dove finisce la fonte). `fino`: quanti byte leggere, per chi non deve vedere
// le righe accodate mentre legge.
async function* blocchi(fonte, { fino = null } = {}) {
  if (Array.isArray(fonte)) { yield* fonte; return; }
  if (Buffer.isBuffer(fonte)) { yield* tagliaBlocchi(fonte); return; }
  if (fino === 0) return;
  const limite = Number.isFinite(fino) ? { end: fino - 1 } : {};
  let coda = [];
  for await (const pezzo of fs.createReadStream(fonte, { highWaterMark: PASSO, ...limite })) {
    const a = pezzo.lastIndexOf(A_CAPO) + 1;
    if (!a) { coda.push(pezzo); continue; }
    coda.push(pezzo.subarray(0, a));
    yield coda.length === 1 ? coda[0] : Buffer.concat(coda);
    coda = a < pezzo.length ? [pezzo.subarray(a)] : [];
  }
  if (coda.length) yield Buffer.concat(coda);
}

// `fn(riga, indice)` per ogni segmento fra due a capo (anche vuoto); se ritorna una promessa la si aspetta.
// Ritorna `aCapo`: se la fonte finisce con un a capo (o è vuota), cioè se un'aggiunta non si incolla a una riga a metà.
async function perRiga(fonte, fn, opzioni) {
  let indice = 0;
  let aCapo = true;
  for await (const blocco of blocchi(fonte, opzioni)) {
    const righe = blocco.toString('utf8').split('\n');
    aCapo = righe[righe.length - 1] === '';
    if (aCapo) righe.pop();
    for (const r of righe) {
      const esito = fn(r, indice++);
      if (esito && typeof esito.then === 'function') await esito;
    }
  }
  return { aCapo };
}

module.exports = { perRiga, blocchi, tagliaBlocchi };
