// La copia in chiaro della lista della Gestione (#3129): per riga il chiaro delle sue buste e il `_updateTime` da cui
// viene, in memoria e su disco (0o600, legata ad account, campi e chiave). Si aprono solo le buste nuove; quelle di un
// lotto grosso in un thread. Non legge Firestore. Prove: tests/unit/chiaroGestione.test.mjs.
'use strict';

const crypto = require('node:crypto');
const { decryptFeedbackObject, bustaDi } = require('./decifraFeedback');
const { firma } = require('./listaGestione');
const { senzaCopia } = require('./copiaRighe');
const { fetta } = require('./righeSuDisco');

// Oltre queste buste da aprire si va nel thread: sotto, il main le apre in meno di un decimo di secondo.
const SOGLIA_THREAD = 150;
const THREAD_MAX = 4;
const BUSTE_PER_THREAD = 1000;
// Ogni quante buste il thread dice a che punto è.
const PASSO = 200;

const improntaDi = (priv) => (priv ? crypto.createHash('sha256').update(String(priv)).digest('hex').slice(0, 32) : '');
const errore = (e) => ({ errore: String((e && e.message) || e) });

function apriQui(buste, priv) {
  let apri;
  try { apri = require('./busteVeloci').apritore(priv); } catch (e) { return buste.map(() => errore(e)); }
  return buste.map((b) => { try { return apri(b); } catch (e) { return errore(e); } });
}

const CORPO_THREAD = `
const { parentPort, workerData } = require('node:worker_threads');
const apri = require(workerData.modulo).apritore(workerData.priv);
const b = workerData.buste;
const out = new Array(b.length);
for (let i = 0; i < b.length; i += 1) {
  try { out[i] = apri(b[i]); } catch (e) { out[i] = { errore: String((e && e.message) || e) }; }
  if ((i + 1) % workerData.passo === 0) parentPort.postMessage({ fatte: i + 1 });
}
parentPort.postMessage({ fine: out });
`;

// Un thread che non parte o muore: le buste si aprono qui a pezzi, lasciando respirare il main fra l'uno e l'altro.
async function aPezzi(buste, priv, avanzamento) {
  const out = [];
  for (let i = 0; i < buste.length; i += PASSO) {
    out.push(...apriQui(buste.slice(i, i + PASSO), priv));
    avanzamento(out.length);
    // eslint-disable-next-line no-await-in-loop
    await new Promise((r) => setImmediate(r));
  }
  return out;
}

/** (buste, priv, { thread, avanzamento(n) }) → [chiaro | { errore }], nello stesso ordine; `n` quante sono aperte. */
async function apriTutte(buste, priv, { thread = false, avanzamento = () => {} } = {}) {
  if (!thread) return apriQui(buste, priv);
  // Un processore resta al main e alla pagina. Una parte piccola non ripaga l'avvio del suo thread.
  const quanti = Math.max(1, Math.min(THREAD_MAX, require('node:os').availableParallelism() - 1, Math.ceil(buste.length / BUSTE_PER_THREAD)));
  const lunga = Math.ceil(buste.length / quanti);
  const fatte = new Array(quanti).fill(0);
  const parti = await Promise.all(fatte.map((_, k) => nelThread(buste.slice(k * lunga, (k + 1) * lunga), priv, (n) => {
    fatte[k] = n;
    avanzamento(fatte.reduce((a, b) => a + b, 0));
  })));
  return parti.flat();
}

function nelThread(buste, priv, avanzamento) {
  return new Promise((resolve) => {
    let finito = false;
    const ripiega = () => { if (!finito) { finito = true; resolve(aPezzi(buste, priv, avanzamento)); } };
    let w;
    try {
      const { Worker } = require('node:worker_threads');
      w = new Worker(CORPO_THREAD, { eval: true, workerData: { modulo: require.resolve('./busteVeloci'), priv, buste, passo: PASSO } });
    } catch (_) { ripiega(); return; }
    w.on('message', (m) => {
      if (m && Number.isInteger(m.fatte)) { avanzamento(m.fatte); return; }
      if (m && Array.isArray(m.fine) && !finito) { finito = true; resolve(m.fine); w.terminate().catch(() => {}); }
    });
    w.on('error', ripiega);
    w.on('exit', ripiega);
  });
}

// La copia delle versioni prima di #3413, un JSON solo: si converte, o il primo avvio riaprirebbe tutte le buste.
function daVecchio(v) {
  if (v.v !== 1 || !v.righe || typeof v.righe !== 'object') return null;
  return { testa: { chi: v.chi, campi: v.campi, impronta: v.impronta }, righe: new Map(Object.entries(v.righe)) };
}

/**
 * `disco` è una copiaRighe; `apri` sostituisce apriTutte nelle prove.
 *   decifra(righe, { chi, campi, priv, progresso({ fatte, di }), ricorda }) → righe in chiaro, nello stesso ordine.
 *     `ricorda: false` per le righe che arrivano da una pagina: la copia la scrive solo ciò che il main ha letto da sé,
 *     o una busta cifrata da chiunque con la pubblica finirebbe nella lista e nella bacheca.
 *   pota(ids) toglie le righe sparite; dimentica() all'uscita dall'account
 */
function creaChiaro({ disco = senzaCopia(), apri = apriTutte, sogliaThread = SOGLIA_THREAD } = {}) {
  let copia;          // undefined = disco non ancora letto; null = niente
  let lettura = null;
  let aperteUltima = 0;
  let aperteInTutto = 0;

  async function dalDisco() {
    const v = await disco.leggi();
    if (copia !== undefined) return;   // dimenticata mentre si leggeva
    copia = v ? {
      chi: String(v.testa.chi || ''), campi: String(v.testa.campi || ''), impronta: String(v.testa.impronta || ''), righe: v.righe,
    } : null;
  }

  async function per(chi, campi, impronta) {
    if (copia === undefined) {
      if (!lettura) lettura = dalDisco().finally(() => { lettura = null; });
      await lettura;
    }
    if (!copia || copia.chi !== chi || copia.campi !== campi || copia.impronta !== impronta) {
      copia = { chi, campi, impronta, righe: new Map(), nuova: true };
    }
    return copia;
  }

  function salva(cambiate) {
    const { chi, campi, impronta, righe, nuova } = copia;
    copia.nuova = false;
    disco.salva({ testa: { chi, campi, impronta }, righe, cambiate: nuova ? null : cambiate });
  }

  function togli() {
    copia = null;
    disco.togli();
  }

  async function decifra(righe, { chi = '', campi = null, priv = null, progresso = null, ricorda = true } = {}) {
    const lista = Array.isArray(righe) ? righe : [];
    // Senza chiave non c'è chiaro da tenere, e quello di una chiave che non c'è più non resta sul disco.
    if (!priv) {
      if (copia !== null) togli();
      aperteUltima = 0;
      return Promise.all(lista.map((r) => decryptFeedbackObject(r || {}, null)));
    }
    const c = await per(String(chi || ''), firma(campi), improntaDi(priv));
    const tenuti = new Set(Array.isArray(campi) ? campi.map(String) : []);
    const f = fetta();
    const buste = [];
    const chiaro = new Map();
    const daAprire = [];
    const fineRiga = [];
    let pronte = 0;
    for (const r of lista) {
      const mie = bustaDi(r);
      buste.push(mie);
      const e = r && r._id && r._updateTime ? c.righe.get(String(r._id)) : null;
      const valida = !!(e && e.u === r._updateTime && e.p);
      let apre = false;
      for (const [p, v] of mie) {
        if (valida && typeof e.p[p] === 'string') { chiaro.set(v, e.p[p]); continue; }
        if (!chiaro.has(v)) { chiaro.set(v, null); daAprire.push(v); }
        apre = true;
      }
      if (apre) fineRiga.push(daAprire.length); else pronte += 1;
      // eslint-disable-next-line no-await-in-loop
      if (f.scaduta()) await f.pausa();
    }
    aperteUltima = daAprire.length;
    aperteInTutto += daAprire.length;

    if (daAprire.length) {
      let riga = 0;
      const avanzamento = (n) => {
        while (riga < fineRiga.length && fineRiga[riga] <= n) riga += 1;
        if (typeof progresso === 'function') { try { progresso({ fatte: pronte + riga, di: lista.length }); } catch (_) {} }
      };
      const aperte = await apri(daAprire, priv, { thread: daAprire.length >= sogliaThread, avanzamento });
      daAprire.forEach((v, i) => chiaro.set(v, aperte[i]));
    }

    const apriUna = async (v) => {
      const x = chiaro.get(v);
      if (typeof x === 'string') return x;
      throw new Error((x && x.errore) || 'busta non aperta');
    };
    const out = [];
    for (const r of lista) {
      // eslint-disable-next-line no-await-in-loop
      out.push(await decryptFeedbackObject(r || {}, priv, { apri: apriUna }));
      // eslint-disable-next-line no-await-in-loop
      if (f.scaduta()) await f.pausa();
    }

    if (!ricorda || c !== copia) return out;
    const cambiate = new Set();
    lista.forEach((r, i) => {
      if (!r || !r._id || !r._updateTime) return;
      const id = String(r._id);
      let e = c.righe.get(id);
      if (e && e.u > r._updateTime) return;
      const mie = buste[i].filter(([p]) => tenuti.has(p.split('.')[0]));
      if (!mie.length) return;
      if (!e || e.u !== r._updateTime || !e.p) { e = { u: r._updateTime, p: {} }; c.righe.set(id, e); cambiate.add(id); }
      for (const [p, v] of mie) {
        const x = chiaro.get(v);
        if (typeof x === 'string' && e.p[p] !== x) { e.p[p] = x; cambiate.add(id); }
      }
    });
    if (cambiate.size) salva(cambiate);
    return out;
  }

  return {
    decifra,
    pota(ids) {
      if (!copia) return;
      const tieni = new Set((Array.isArray(ids) ? ids : []).map(String));
      const tolte = [];
      for (const id of Array.from(copia.righe.keys())) if (!tieni.has(id)) { copia.righe.delete(id); tolte.push(id); }
      // Per intero: una riga tolta con un'aggiunta in fondo resterebbe leggibile nel file fino alla prossima riscrittura.
      if (tolte.length) salva(null);
    },
    dimentica: togli,
    /** Le buste aperte dall'ultima decifratura, e da sempre: le prove contano quelle. */
    aperteUltima: () => aperteUltima,
    aperteInTutto: () => aperteInTutto,
    righeTenute: () => (copia ? copia.righe.size : 0),
    scritto: () => disco.scritto(),
  };
}

module.exports = { creaChiaro, daVecchio, apriTutte, improntaDi, SOGLIA_THREAD };
