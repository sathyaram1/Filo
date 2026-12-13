// I conti della Gestione fatti una volta sola (#3413): memo per feedback, richieste di fusione per chiave, ordini con
// la chiave fuori dal comparatore. Non sa cosa vuol dire uno stato: quello è di manageReview.js. PURO.
(function (global) {
  'use strict';

  // Da cosa dipende un giudizio oltre al feedback: con uno di questi diverso il memo non vale.
  const AMBIENTE = ['fusioni', 'fusioniLette', 'releasedVersion', 'statoRichiesta', 'dettaglioLetto', 'locali', 'lavoriServer'];

  /**
   * Il memo di UN passaggio sincrono: chi lo crea lo butta a fine passaggio, perché i feedback si modificano anche sul
   * posto. Vale solo per l'ambiente con cui nasce, così un memo passato con altre fusioni non risponde.
   */
  function creaMemo(opts) {
    const o = opts || {};
    return { ambiente: AMBIENTE.map((k) => o[k]), tavole: new Map() };
  }
  function vale(memo, opts) {
    return !!memo && Array.isArray(memo.ambiente) && AMBIENTE.every((k, i) => memo.ambiente[i] === opts[k]);
  }

  /** `calcola(fb, opts)`, o quello che `opts.memo` ha già calcolato con questo nome per questo oggetto. */
  function daMemo(nome, fb, opts, calcola) {
    if (!opts || !opts.memo || !fb || typeof fb !== 'object' || !vale(opts.memo, opts)) return calcola(fb, opts);
    let t = opts.memo.tavole.get(nome);
    if (!t) { t = new WeakMap(); opts.memo.tavole.set(nome, t); }
    if (t.has(fb)) return t.get(fb);
    const v = calcola(fb, opts);
    t.set(fb, v);
    return v;
  }

  /** A quale pratica appartiene una richiesta: per id se ce l'ha, altrimenti per numero; '' = a nessuna. */
  function chiaveRichiesta(req) {
    if (!req) return '';
    const id = String(req.feedbackId || '').trim();
    if (id) return `id:${id}`;
    const num = String(req.num || '').trim().replace(/^#+/, '');
    return num ? `num:${num}` : '';
  }

  // Un elenco nuovo arriva sempre come array nuovo; la lunghezza copre chi ci aggiunge o toglie sul posto.
  const INDICI = new WeakMap();
  function indiceDi(elenco) {
    const c = INDICI.get(elenco);
    if (c && c.n === elenco.length) return c.per;
    const per = new Map();
    elenco.forEach((r, i) => {
      const k = chiaveRichiesta(r);
      if (!k) return;
      if (!per.has(k)) per.set(k, []);
      per.get(k).push({ i, r });
    });
    INDICI.set(elenco, { n: elenco.length, per });
    return per;
  }

  /** Le richieste di `elenco` con una di queste chiavi, nell'ordine dell'elenco. */
  function richiesteCon(elenco, chiavi) {
    if (!Array.isArray(elenco) || !elenco.length) return [];
    const per = indiceDi(elenco);
    const voci = [];
    for (const k of chiavi) if (per.has(k)) voci.push(...per.get(k));
    if (voci.length > 1) voci.sort((a, b) => a.i - b.i);
    return voci.map((v) => v.r);
  }

  /** Una copia ordinata (stabile) dove `chiave` si calcola una volta per elemento. */
  function ordinaPer(lista, chiave, confronta) {
    return lista.map((v) => ({ v, k: chiave(v) })).sort((a, b) => confronta(a.k, b.k)).map((x) => x.v);
  }
  const quandoCreato = (x) => new Date((x && x.createdAt) || 0).getTime();
  /** Dal più recente. */
  function piuRecentiPrima(lista) {
    return ordinaPer(lista, quandoCreato, (a, b) => b - a);
  }

  const api = { creaMemo, vale, daMemo, chiaveRichiesta, richiesteCon, ordinaPer, quandoCreato, piuRecentiPrima };
  global.SN_MEMO_GESTIONE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : self);
