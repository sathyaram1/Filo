// Una copia su disco fatta di righe con un id (#3413): un giro aggiunge in fondo le sole righe cambiate, e lettura e
// riscrittura intera vanno a fette, perché il main non resti fermo. Un thread non aiuta: passargli le righe costa quanto
// serializzarle. Non sa cosa c'è nelle righe. Prove: tests/unit/copiaRighe.test.mjs.
'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const { scrivi, leggi: leggiFile } = require('./scritturaAtomica');

// Quanto dura al più una fetta di lavoro sul thread: mezzo fotogramma.
const FETTA_MS = 8;
const PEZZO = 512 * 1024;
// Oltre il doppio delle righe vive (con un minimo, per le copie piccole) il file si riscrive senza le vecchie.
const SCARTO_MIN = 500;

const respiro = () => new Promise((r) => setImmediate(r));

/** Lascia respirare il thread ogni FETTA_MS: `if (f.scaduta()) await f.pausa()` dentro un ciclo lungo. */
function fetta(ms = FETTA_MS) {
  let da = performance.now();
  return {
    scaduta: () => performance.now() - da > ms,
    pausa: async () => { await respiro(); da = performance.now(); },
  };
}

const testo = (v) => JSON.stringify(v);

/**
 * `percorso()` → dove sta il file, '' se non si sa. `daVecchio(oggetto)` converte la copia di una versione prima, che era
 * un JSON solo, in { testa, righe }.
 *   leggi()                             → { testa, righe: Map } | null
 *   scalda()                            → comincia la prima lettura prima che qualcuno la chieda: `leggi` riprende quella
 *   salva({ testa, righe, cambiate })   → `righe` è la Map viva, letta quando si scrive; `cambiate` gli id toccati (uno che
 *                                         non è più in `righe` si toglie), o null per riscriverle tutte
 *   togli()                             → subito, e nessuna scrittura partita prima rimette il file
 */
function creaCopiaRighe({ percorso, daVecchio = () => null, mode = 0o600, scartoMin = SCARTO_MIN } = {}) {
  let giro = 0;
  let nelFile = -1;          // righe scritte nel file; -1: il file non c'è o non è nostro, la prossima scrittura è intera
  let attesa = null;         // { testa, righe, ids: Set | null }
  let coda = Promise.resolve();
  let scritture = 0;
  let anticipata = null;
  let chiesta = false;       // dopo la prima lettura le righe le tiene chi le ha chieste: riscaldare le terrebbe due volte

  async function leggi() {
    const f = percorso();
    if (!f) return null;
    const mio = giro;
    let buf;
    try { buf = await leggiFile(f); } catch (_) { return null; }
    if (!buf || !buf.length) return null;
    const righe = new Map();
    let testa = null;
    let viste = 0;
    const f8 = fetta();
    for (let i = 0; i < buf.length;) {
      let fine = buf.indexOf(10, i);
      if (fine < 0) fine = buf.length;
      if (fine > i) {
        let v = null;
        // Una riga strappata da un arresto a metà si salta: la testa di quella scrittura viene dopo le righe.
        try { v = JSON.parse(buf.toString('utf8', i, fine)); } catch (_) { v = null; }
        if (Array.isArray(v)) {
          viste += 1;
          if (v.length > 1) righe.set(String(v[0]), v[1]);
          else righe.delete(String(v[0]));
        } else if (v && v.v === 2 && v.testa) testa = v.testa;
        else if (v && !viste && !testa) {
          const c = daVecchio(v);
          if (!c || !(c.righe instanceof Map) || mio !== giro) return null;
          salva(c);   // si converte subito, o ogni avvio rileggerebbe il file vecchio in un colpo solo
          return c;
        }
      }
      i = fine + 1;
      // eslint-disable-next-line no-await-in-loop
      if (f8.scaduta()) await f8.pausa();
    }
    if (!testa || mio !== giro) return null;
    nelFile = viste;
    return { testa, righe };
  }

  async function* tutto({ testa, righe }) {
    const f8 = fetta();
    let pezzo = `${testo({ v: 2, testa })}\n`;
    for (const [id, r] of righe) {
      pezzo += `${testo([id, r])}\n`;
      if (pezzo.length > PEZZO || f8.scaduta()) { yield pezzo; pezzo = ''; await f8.pausa(); }
    }
    if (pezzo) yield pezzo;
  }

  async function aggiungi(f, { testa, righe, ids }) {
    // L'a capo davanti chiude una riga strappata; la testa in fondo vale solo se le righe ci sono tutte.
    const fh = await fsp.open(f, fs.constants.O_WRONLY | fs.constants.O_APPEND);
    try {
      const f8 = fetta();
      let pezzo = '\n';
      for (const id of ids) {
        const r = righe.get(id);
        pezzo += `${testo(r === undefined ? [id] : [id, r])}\n`;
        if (pezzo.length > PEZZO || f8.scaduta()) { await fh.appendFile(pezzo); pezzo = ''; await f8.pausa(); }
      }
      await fh.appendFile(`${pezzo}${testo({ v: 2, testa })}\n`);
      await fh.sync();
    } finally { await fh.close(); }
  }

  async function scriviAttesa(mio) {
    if (mio !== giro) return;   // quello che aspetta adesso è di chi ha scritto dopo
    const a = attesa;
    attesa = null;
    const f = percorso();
    if (!a || !f) return;
    scritture += 1;
    try {
      const vive = a.righe.size;
      if (a.ids && nelFile >= 0 && nelFile + a.ids.size <= Math.max(vive * 2, vive + scartoMin)) {
        await aggiungi(f, a);
        nelFile += a.ids.size;
      } else {
        nelFile = -1;
        const fatta = await scrivi(f, tutto(a), { mode, primaDiRinominare: () => mio === giro });
        if (fatta) nelFile = vive;
      }
    } catch (_) { nelFile = -1; }
    if (mio !== giro) { nelFile = -1; try { fs.rmSync(f, { force: true }); } catch (_) {} }
  }

  function salva({ testa, righe, cambiate = null }) {
    const gia = !!attesa;
    const ids = cambiate && (!attesa || attesa.ids) ? new Set(attesa ? attesa.ids : []) : null;
    if (ids) for (const id of cambiate) ids.add(String(id));
    attesa = { testa, righe, ids };
    if (gia) return;
    const mio = giro;
    coda = coda.then(respiro).then(() => scriviAttesa(mio));
  }

  return {
    leggi() {
      chiesta = true;
      const p = anticipata || leggi();
      anticipata = null;
      return p;
    },
    scalda() {
      if (chiesta) return Promise.resolve();
      if (!anticipata) anticipata = leggi();
      return anticipata.then(() => {});
    },
    salva,
    togli() {
      anticipata = null;
      giro += 1;
      nelFile = -1;
      attesa = null;
      const f = percorso();
      if (f) { try { fs.rmSync(f, { force: true }); } catch (_) {} }
    },
    scritto: () => coda,
    /** Quante scritture sono partite: le prove contano quelle. */
    scritture: () => scritture,
  };
}

/** La stessa forma senza un file: chi la usa tiene tutto in memoria. */
const senzaCopia = () => ({ leggi: async () => null, scalda: async () => {}, salva() {}, togli() {}, scritto: async () => {}, scritture: () => 0 });

module.exports = { creaCopiaRighe, senzaCopia, fetta, FETTA_MS };
