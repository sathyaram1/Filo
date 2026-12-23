// La lista della Gestione e le schede pubbliche tenute dal main fra un'apertura e l'altra, anche su disco (#2470):
// all'apertura si chiedono i cambiati e il conto, non tutto. Non legge da sé: le letture le passa chi lo crea.
// Il conto fra cambiati, conto, versioni e lettura intera sta qui; i tempi in PIENO_MS e MARGINE_MS.

'use strict';

const { senzaCopia } = require('./copiaRighe');

// Oltre questo tempo dall'ultimo riallineamento si confrontano tutte le versioni (#3129): è il ritardo massimo con cui
// si vede chi scrive senza firmare `updatedAt`, come il riallineamento del giro (feedbackLive RECONCILE_MS).
const PIENO_MS = 6 * 60 * 60 * 1000;
// Margine sull'ora della lettura precedente del server, per chi firma con l'orologio un po' indietro.
const MARGINE_MS = 20 * 1000;
// Due domande alle schede a meno di così rispondono con quello che c'è: l'apertura le chiede due volte di fila.
const SCHEDE_FRESCHE_MS = 30 * 1000;
// Freno contro un ciclo sulle schede cambiate: oltre, si rilegge tutto.
const SCHEDE_PAGINE_MAX = 20;

const firma = (campi) => (Array.isArray(campi) && campi.length ? campi.map(String).join(',') : '');

const perIdDi = (rows) => new Map((Array.isArray(rows) ? rows : []).filter((r) => r && r._id).map((r) => [String(r._id), r]));

// Le copie delle versioni prima di #3413, un JSON solo con `rows`, sia la lista sia le schede.
function daVecchio(v) {
  if (v.v !== 1 || !Array.isArray(v.rows)) return null;
  const { v: _v, rows, ...testa } = v;
  return { testa, righe: perIdDi(rows) };
}

// Quanti documenti per richiesta quando si rileggono le righe cambiate per versione.
const RIGHE_PER_VOLTA = 100;

/**
 * Le righe della Gestione. `carica` torna { rows, complete, readTime, pienoAt, daCopia }:
 * `pienoAt` è l'ora dell'ultimo riallineamento completo, che il giro usa per contare il prossimo.
 *   leggiTutti({ fields })                → { rows, complete, readTime }
 *   leggiCambiati({ since, fields })      → { rows, complete, readTime }
 *   conta()                               → intero | null
 *   leggiVersioni()                       → { versions: [{ _id, _updateTime }], complete, readTime }  (facoltativa)
 *   leggiRighe(ids, { fields })           → [riga]                                               (facoltativa)
 *   disco                                 → una copiaRighe
 */
function creaLista({
  leggiTutti, leggiCambiati, conta, leggiVersioni = null, leggiRighe = null,
  disco = senzaCopia(),
  adesso = () => Date.now(), pienoMs = PIENO_MS, margineMs = MARGINE_MS,
} = {}) {
  let copia;          // undefined = disco non ancora letto; null = niente. { chi, campi, readTime, pienoAt, righe: Map }
  let inVolo = null;

  async function copiaPer(chi, campi) {
    if (copia === undefined) {
      const v = await disco.leggi();
      if (copia === undefined) copia = v ? { ...v.testa, righe: v.righe } : null;
    }
    const c = copia;
    if (!c || c.chi !== chi || c.campi !== firma(campi) || !c.readTime) return null;
    return c;
  }

  // `cambiate`: gli id da scrivere, null per tutti, false per non toccare il file. L'ora della lettura da sola non si
  // scrive: al riavvio si chiede da quella di prima.
  function metti(c, cambiate) {
    copia = c;
    if (cambiate === false) return;
    const { righe, ...testa } = c;
    disco.salva({ testa, righe, cambiate });
  }

  async function daCapo(chi, campi) {
    const inizio = adesso();
    const r = await leggiTutti({ fields: campi });
    const rows = Array.isArray(r && r.rows) ? r.rows : [];
    const complete = !!(r && r.complete !== false);
    const readTime = String((r && r.readTime) || '');
    if (complete && readTime) metti({ chi, campi: firma(campi), readTime, pienoAt: inizio, righe: perIdDi(rows) }, null);
    return { rows, complete, readTime, pienoAt: inizio, daCopia: false };
  }

  async function dallaCopia(c, campi) {
    const since = new Date(Math.max(0, Date.parse(c.readTime) - margineMs)).toISOString();
    const [cambiati, n] = await Promise.all([
      leggiCambiati({ since, fields: campi }),
      Promise.resolve().then(conta).catch(() => null),
    ]);
    if (!cambiati || cambiati.complete === false || !cambiati.readTime || !Number.isInteger(n)) return null;
    const righe = new Map(c.righe);
    const cambiate = [];
    for (const r of Array.isArray(cambiati.rows) ? cambiati.rows : []) {
      if (!r || !r._id) continue;
      const mia = righe.get(String(r._id));
      if (mia && mia._updateTime && r._updateTime && r._updateTime < mia._updateTime) continue;
      if (!mia || !r._updateTime || mia._updateTime !== r._updateTime) cambiate.push(String(r._id));
      righe.set(String(r._id), r);
    }
    // Un conto diverso è una cancellazione o un arrivo che i cambiati non dicono: decidono le versioni.
    if (righe.size !== n) return null;
    const readTime = String(cambiati.readTime);
    metti({ ...c, readTime, righe }, cambiate.length ? cambiate : false);
    return { rows: Array.from(righe.values()), complete: true, readTime, pienoAt: Number(c.pienoAt), daCopia: true };
  }

  // Il riallineamento con le sole versioni (id e `_updateTime`): si rileggono le righe diverse o nuove, si tolgono
  // quelle sparite. null se una lettura non torna intera: allora si rilegge tutto.
  async function daVersioni(c, campi) {
    if (typeof leggiVersioni !== 'function' || typeof leggiRighe !== 'function') return null;
    const inizio = adesso();
    const v = await leggiVersioni();
    if (!v || v.complete === false || !v.readTime || !Array.isArray(v.versions)) return null;
    const mie = c.righe;
    const ids = v.versions.filter((x) => x && x._id).map((x) => String(x._id));
    const daLeggere = v.versions.filter((x) => {
      const mia = x && x._id && mie.get(String(x._id));
      return x && x._id && (!mia || !x._updateTime || mia._updateTime !== x._updateTime);
    }).map((x) => String(x._id));
    const cambiate = new Set(daLeggere);
    const lette = new Map();
    for (let i = 0; i < daLeggere.length; i += RIGHE_PER_VOLTA) {
      // eslint-disable-next-line no-await-in-loop
      const righe = await leggiRighe(daLeggere.slice(i, i + RIGHE_PER_VOLTA), { fields: campi });
      for (const r of Array.isArray(righe) ? righe : []) if (r && r._id) lette.set(String(r._id), r);
    }
    // Una riga cambiata che non torna è sparita fra le due letture: resta fuori, come una cancellata.
    const rows = ids.map((id) => lette.get(id) || (cambiate.has(id) ? null : mie.get(id))).filter(Boolean);
    const readTime = String(v.readTime);
    const righe = perIdDi(rows);
    const sparite = Array.from(mie.keys()).filter((id) => !righe.has(id));
    metti({ ...c, readTime, pienoAt: inizio, righe }, [...cambiate, ...sparite]);
    return { rows, complete: true, readTime, pienoAt: inizio, daCopia: true };
  }

  async function carica({ chi = '', campi = null } = {}) {
    const c = await copiaPer(String(chi || ''), campi);
    if (c) {
      let r = null;
      const fresca = adesso() - Number(c.pienoAt) < pienoMs;
      if (fresca) { try { r = await dallaCopia(c, campi); } catch (_) { r = null; } }
      if (!r) { try { r = await daVersioni(copia || c, campi); } catch (_) { r = null; } }
      if (r) return r;
    }
    return daCapo(String(chi || ''), campi);
  }

  return {
    /** Due aperture insieme pagano una lettura sola. */
    carica(opts) {
      if (inVolo) return inVolo;
      inVolo = carica(opts).finally(() => { inVolo = null; });
      return inVolo;
    },
    /** Le righe in mano fra quelle chieste, cifrate come sono. */
    righe: (ids) => (copia && Array.isArray(ids) ? ids.map((id) => copia.righe.get(String(id))).filter(Boolean) : []),
    // All'uscita dall'account la copia non resta sul disco.
    dimentica() {
      copia = null;
      disco.togli();
    },
  };
}

/**
 * Le schede pubbliche in mano al main: tutte alla prima lettura e ogni `pienoMs`, nel mezzo le sole cambiate
 * dal segnalibro (`publishedAt`), come la bacheca. Le scritture del main le aggiorna chi le fa (`scritta`, `tolta`).
 *   leggiTutte()                          → [scheda]
 *   leggiCambiate({ since })              → { rows, complete }
 */
function creaSchede({
  leggiTutte, leggiCambiate, disco = senzaCopia(),
  adesso = () => Date.now(), pienoMs = PIENO_MS, frescheMs = SCHEDE_FRESCHE_MS, pagineMax = SCHEDE_PAGINE_MAX,
} = {}) {
  let stato;          // { perId: Map, segnalibro, pienoAt, guardateAt }
  let inVolo = null;

  function segna(perId, righe, segnalibro) {
    let s = segnalibro;
    for (const r of righe) {
      if (!r || !r._id) continue;
      perId.set(String(r._id), r);
      const p = String(r.publishedAt || '');
      if (p > s) s = p;
    }
    return s;
  }

  function salva(cambiate = null) {
    disco.salva({ testa: { segnalibro: stato.segnalibro, pienoAt: stato.pienoAt }, righe: stato.perId, cambiate });
  }

  async function dalDisco() {
    const c = await disco.leggi();
    if (!c || !(adesso() - Number(c.testa.pienoAt) < pienoMs)) return null;
    return { perId: c.righe, segnalibro: String(c.testa.segnalibro || ''), pienoAt: Number(c.testa.pienoAt), guardateAt: 0 };
  }

  async function tutte() {
    const inizio = adesso();
    const rows = await leggiTutte();
    const perId = new Map();
    const segnalibro = segna(perId, Array.isArray(rows) ? rows : [], '');
    stato = { perId, segnalibro, pienoAt: inizio, guardateAt: inizio };
    salva();
  }

  async function cambiate() {
    let since = stato.segnalibro;
    const toccate = [];
    for (let p = 0; p < pagineMax; p += 1) {
      // eslint-disable-next-line no-await-in-loop
      const r = await leggiCambiate({ since });
      const righe = Array.isArray(r && r.rows) ? r.rows : [];
      stato.segnalibro = segna(stato.perId, righe, stato.segnalibro);
      for (const x of righe) if (x && x._id) toccate.push(String(x._id));
      if (r && r.complete) {
        stato.guardateAt = adesso();
        if (toccate.length) salva(toccate);
        return true;
      }
      if (stato.segnalibro === since) break;
      since = stato.segnalibro;
    }
    return false;
  }

  async function leggi({ fresh = false } = {}) {
    if (stato === undefined) stato = await dalDisco();
    const ora = adesso();
    if (!fresh && stato && ora - stato.guardateAt < frescheMs) return;
    if (fresh || !stato || ora - stato.pienoAt >= pienoMs || !stato.segnalibro) { await tutte(); return; }
    if (!(await cambiate())) await tutte();
  }

  return {
    async tutte(opts) {
      if (!inVolo) inVolo = leggi(opts).finally(() => { inVolo = null; });
      await inVolo;
      return stato ? Array.from(stato.perId.values()) : [];
    },
    scritta(id, scheda) {
      if (!stato || !id) return;
      stato.perId.set(String(id), { ...(stato.perId.get(String(id)) || {}), ...scheda, _id: String(id) });
      salva([String(id)]);
    },
    tolta(id) {
      if (!stato || !id) return;
      stato.perId.delete(String(id));
      salva([String(id)]);
    },
    // Una scrittura di cui non si sa l'esito: la prossima domanda rilegge tutto.
    dimentica() { if (stato) { stato.pienoAt = 0; stato.guardateAt = 0; } },
  };
}

// Una lista preparata e non chiesta entro questo tempo è vecchia: chi arriva dopo la rilegge.
const ANTICIPO_MS = 15 * 1000;

/**
 * La lista cominciata prima che la pagina la chieda: `parti` quando la pagina comincia a caricarsi, `prendi` una volta
 * sola, con lo stesso account e gli stessi campi. `prepara({ campi, progresso })`; chi prende riceve l'avanzamento.
 */
function creaAnticipo({ prepara, adesso = () => Date.now(), durataMs = ANTICIPO_MS } = {}) {
  let ora = null;
  return {
    parti(chi, campi) {
      if (ora && !ora.finita && ora.chi === chi && ora.campi === firma(campi)) return;
      const mia = { chi, campi: firma(campi), finita: 0, progresso: null, ultimo: null };
      ora = mia;
      mia.promessa = Promise.resolve().then(() => prepara({
        campi,
        progresso: (p) => { mia.ultimo = p; if (mia.progresso) mia.progresso(p); },
      })).finally(() => { mia.finita = adesso(); });
      mia.promessa.catch(() => { if (ora === mia) ora = null; });
      // Tremila righe in chiaro non restano in memoria per una pagina che non le ha chieste.
      mia.promessa.then(() => setTimeout(() => { if (ora === mia) ora = null; }, durataMs).unref?.(), () => {});
    },
    prendi(chi, campi, progresso = null) {
      const mia = ora;
      if (!mia || mia.chi !== chi || mia.campi !== firma(campi) || (mia.finita && adesso() - mia.finita > durataMs)) return null;
      ora = null;
      mia.progresso = progresso;
      if (progresso && mia.ultimo && !mia.finita) progresso(mia.ultimo);
      return mia.promessa;
    },
  };
}

module.exports = { creaLista, creaAnticipo, creaSchede, daVecchio, firma, PIENO_MS, MARGINE_MS, SCHEDE_FRESCHE_MS };
