// Una copia su disco fatta di righe con un id e una testa (#3413): le righe le tiene chi la usa, un giro aggiunge in fondo
// le sole cambiate, sopra righeSuDisco.js. Niente thread: passargli le righe costa quanto serializzarle.
// Non sa cosa c'è nelle righe. Prove: tests/unit/copiaRighe.test.mjs.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const Righe = require('./righeSuDisco');
const { togliTemporanei } = require('./scritturaAtomica');

// Oltre il doppio delle righe vive (con un minimo, per le copie piccole) il file si riscrive senza le vecchie.
const SCARTO_MIN = 500;

const { riga } = Righe;
const rigaTesta = (testa) => riga({ v: 2, testa });

// Un file cifrato comincia con la sua chiave, custodita dal portachiavi: togliere il file toglie anche lei (#3790).
const INIZIO_CIFRATO = '{"v":3,"k":"';
const IV = 12;
const SIGILLO = 16;

function cifraRiga(testo, chiave) {
  const iv = crypto.randomBytes(IV);
  const c = crypto.createCipheriv('aes-256-gcm', chiave, iv);
  const corpo = Buffer.concat([c.update(testo, 'utf8'), c.final()]);
  return riga(Buffer.concat([iv, c.getAuthTag(), corpo]).toString('base64'));
}

function decifraRiga(testo, chiave) {
  const b = Buffer.from(testo, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', chiave, b.subarray(0, IV), { authTagLength: SIGILLO });
  d.setAuthTag(b.subarray(IV, IV + SIGILLO));
  return JSON.parse(Buffer.concat([d.update(b.subarray(IV + SIGILLO)), d.final()]).toString('utf8'));
}

/** Toglie il file se non è cifrato: le versioni prima di #3790 lo scrivevano in chiaro. */
function togliSeInChiaro(file) {
  let fd = null;
  try {
    fd = fs.openSync(file, 'r');
    const b = Buffer.alloc(INIZIO_CIFRATO.length);
    fs.readSync(fd, b, 0, b.length, 0);
    if (b.toString('latin1') === INIZIO_CIFRATO) return;
  } catch (_) { return; } finally { if (fd !== null) fs.closeSync(fd); }
  try { fs.rmSync(file, { force: true }); } catch (_) {}
}

/**
 * `percorso()` → dove sta il file, '' se non si sa. `daVecchio(oggetto)` converte la copia di una versione prima, che era
 * un JSON solo, in { testa, righe }.
 * `portachiavi` { disponibile(), custodisci(chiave) → testo, apri(testo) → chiave }: con lui le righe sono cifrate, e finché
 * non è disponibile non si legge né si scrive niente.
 *   leggi()                             → { testa, righe: Map } | null
 *   scalda()                            → comincia la prima lettura prima che qualcuno la chieda: `leggi` riprende quella
 *   salva({ testa, righe, cambiate })   → `righe` è la Map viva, letta quando si scrive; `cambiate` gli id toccati (uno che
 *                                         non è più in `righe` si toglie), o null per riscriverle tutte
 *   togli()                             → subito, e nessuna scrittura partita prima rimette il file
 */
function creaCopiaRighe({ percorso, daVecchio = () => null, portachiavi = null, mode = 0o600, scartoMin = SCARTO_MIN } = {}) {
  let giro = 0;
  let chiave = null;         // quella del file che c'è adesso
  let nelFile = -1;          // righe scritte nel file; -1: il file non c'è o va rifatto, la prossima scrittura è intera
  let attesa = null;         // { testa, righe, ids: Set | null }
  const fila = Righe.creaFila();
  let scritture = 0;
  let anticipata = null;
  let chiesta = false;       // dopo la prima lettura le righe le tiene chi le ha chieste: riscaldare le terrebbe due volte

  async function leggi() {
    const f = percorso();
    if (!f || (portachiavi && !portachiavi.disponibile())) return null;
    const mio = giro;
    let sua = null;
    const righe = new Map();
    let testa = null;
    let viste = 0;
    let vecchia = null;
    let letto = null;
    try {
      letto = await Righe.leggi(f, (scritta) => {
        let v = scritta;
        if (portachiavi) {
          if (!sua) { if (v.v !== 3) return false; sua = portachiavi.apri(v.k); return true; }
          try { v = decifraRiga(v, sua); } catch (_) { return false; }
        }
        if (Array.isArray(v)) {
          viste += 1;
          if (v.length > 1) righe.set(String(v[0]), v[1]);
          else righe.delete(String(v[0]));
          return true;
        }
        if (v.v === 2 && v.testa) { testa = v.testa; return true; }
        if (!viste && !testa && !vecchia) vecchia = daVecchio(v);
        return false;
      });
    } catch (_) { return null; }
    if (!letto || mio !== giro) return null;
    if (vecchia && vecchia.righe instanceof Map) {
      salva(vecchia);   // si converte subito, o ogni avvio rileggerebbe il file vecchio in un colpo solo
      return vecchia;
    }
    if (!testa) return null;
    chiave = sua;
    nelFile = letto.guasto ? -1 : viste;
    return { testa, righe };
  }

  const chiudi = (testo) => (portachiavi ? cifraRiga(testo, chiave) : testo);

  function* tutto({ testa, righe }) {
    if (portachiavi) {
      chiave = crypto.randomBytes(32);
      yield `${INIZIO_CIFRATO}${portachiavi.custodisci(chiave)}"}\n`;
    }
    yield chiudi(rigaTesta(testa));
    for (const [id, r] of righe) yield chiudi(riga([id, r]));
  }

  // La testa in fondo: vale solo se prima ci sono tutte le righe.
  function* soloCambiate({ testa, righe, ids }) {
    for (const id of ids) {
      const r = righe.get(id);
      yield chiudi(riga(r === undefined ? [id] : [id, r]));
    }
    yield chiudi(rigaTesta(testa));
  }

  async function scriviAttesa(mio) {
    if (mio !== giro) return;   // quello che aspetta adesso è di chi ha scritto dopo
    const a = attesa;
    attesa = null;
    const f = percorso();
    if (!a || !f) return;
    // Le righe di questo giro non arrivano nel file: la prossima scrittura lo rifà intero.
    if (portachiavi && !portachiavi.disponibile()) { nelFile = -1; return; }
    scritture += 1;
    try {
      const vive = a.righe.size;
      if (a.ids && nelFile >= 0 && nelFile + a.ids.size <= Math.max(vive * 2, vive + scartoMin)) {
        await Righe.accoda(f, soloCambiate(a), { crea: false });
        nelFile += a.ids.size;
      } else {
        nelFile = -1;
        const fatta = await Righe.riscrivi(f, tutto(a), { mode, primaDiRinominare: () => mio === giro });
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
    fila.metti(async () => { await Righe.respiro(); await scriviAttesa(mio); });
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
      if (!f) return;
      try { fs.rmSync(f, { force: true }); } catch (_) {}
      // Anche quello che una scrittura interrotta da un arresto ha lasciato accanto: è una copia intera.
      const pulite = togliTemporanei(f).catch(() => {});
      fila.metti(() => pulite);
    },
    scritto: () => fila.finita(),
    /** Quante scritture sono partite: le prove contano quelle. */
    scritture: () => scritture,
  };
}

/** La stessa forma senza un file: chi la usa tiene tutto in memoria. */
const senzaCopia = () => ({ leggi: async () => null, scalda: async () => {}, salva() {}, togli() {}, scritto: async () => {}, scritture: () => 0 });

module.exports = { creaCopiaRighe, senzaCopia, togliSeInChiaro };
