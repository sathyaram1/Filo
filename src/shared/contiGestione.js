// I conti delle app di Gestione che non vengono da una scheda (#4302): code per priorità, oggi, fusioni nel tempo.
// Ogni conto porta gli id dei feedback contati, che il clic apre. Tutte funzioni pure.
// Prove: tests/unit/contiGestione.test.mjs.

(function (global) {
  'use strict';

  const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
  const PRIORITA = Object.freeze([3, 2, 1, 0]);
  // Quanti periodi mostra il grafico aperto: in piccolo sono gli ultimi 14 giorni.
  const PASSI = Object.freeze({ giorno: 30, settimana: 26, mese: 24 });
  const GIORNI_IN_PICCOLO = 14;

  const A = () => global.SN_FEEDBACK_ANDAMENTO;
  const ms = (v) => { const t = typeof v === 'number' ? v : v ? Date.parse(String(v)) : NaN; return Number.isFinite(t) && t > 0 ? t : null; };
  const idDi = (f) => String((f && f._id) || '');

  /** La Fila divisa per priorità, e da quando aspetta il più vecchio di ognuna → { 3: { n, ids, dal }, … }. PURA. */
  function code(fila) {
    const out = {};
    for (const p of PRIORITA) out[p] = { n: 0, ids: [], dal: null };
    for (const f of fila || []) {
      const c = out[global.SN_MANAGE_REVIEW.priorityOf(f)];
      const t = ms(f.createdAt);
      c.n += 1;
      c.ids.push(idDi(f));
      if (t && (c.dal === null || t < c.dal)) c.dal = t;
    }
    return out;
  }

  /** Arrivati, risolti e fusi da mezzanotte, e quanti erano ieri alla stessa ora → { arrivati: { n, ids, ieri }, … }. PURA. */
  function oggi(feedbacks, adesso) {
    const mezzanotte = new Date(adesso); mezzanotte.setHours(0, 0, 0, 0);
    const ieri = new Date(mezzanotte); ieri.setDate(ieri.getDate() - 1);
    const ieriOra = new Date(adesso); ieriOra.setDate(ieriOra.getDate() - 1);
    const conto = (coppie) => {
      const out = { n: 0, ids: [], ieri: 0 };
      for (const [t, ids] of coppie) {
        if (t === null || t > adesso) continue;
        if (t >= mezzanotte.getTime()) { out.n += 1; out.ids.push(...ids); } else if (t >= ieri.getTime() && t <= ieriOra.getTime()) out.ieri += 1;
      }
      return out;
    };
    const tutti = feedbacks || [];
    // `resolvedAt` resta scritto su un feedback riaperto: conta chi è chiuso adesso.
    const chiuso = (f) => ['done', 'archived'].includes(global.SN_MANAGE_REVIEW.normalizeStatus(f).status);
    return {
      arrivati: conto(tutti.map((f) => [ms(f.createdAt), [idDi(f)]])),
      risolti: conto(tutti.filter((f) => f.resolvedAt && chiuso(f)).map((f) => [ms(f.resolvedAt), [idDi(f)]])),
      fusi: conto(A().elencoFusioni(tutti).map((x) => [x.t, x.ids])),
    };
  }

  // L'inizio del periodo che contiene `t`, e quello di `n` periodi prima: sul calendario, così un cambio d'ora non sposta niente.
  function inizio(t, passo, indietro = 0) {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    if (passo === 'mese') { d.setDate(1); d.setMonth(d.getMonth() - indietro); } else {
      if (passo === 'settimana') d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      d.setDate(d.getDate() - indietro * (passo === 'settimana' ? 7 : 1));
    }
    return d.getTime();
  }
  function nomePeriodo(t, passo) {
    const d = new Date(t);
    if (passo === 'mese') return `${MESI[d.getMonth()]} ${d.getFullYear()}`;
    return `${passo === 'settimana' ? 'dal ' : ''}${d.getDate()} ${MESI[d.getMonth()]}`;
  }

  /**
   * Le fusioni per giorno, settimana o mese, dal periodo più vecchio a quello in corso. Prima della prima fusione segnata
   * il valore non si sa: null, non zero. → [{ nome, valore, ids, fusioni: [{ t, ids }], parziale? }]. PURA.
   */
  function fusioni(feedbacks, { passo = 'giorno', quanti = PASSI[passo], adesso }) {
    const tutte = A().elencoFusioni(feedbacks);
    const voci = [];
    const per = new Map();
    for (let i = quanti - 1; i >= 0; i -= 1) {
      const t = inizio(adesso, passo, i);
      const v = { nome: nomePeriodo(t, passo), valore: null, ids: [], fusioni: [], ...(i ? {} : { parziale: true }) };
      voci.push(v);
      per.set(t, v);
    }
    if (!tutte.length) return voci;
    const prima = inizio(tutte[0].t, passo);
    for (const [t, v] of per) if (t >= prima) v.valore = 0;
    for (const x of tutte) {
      const v = per.get(inizio(x.t, passo));
      if (!v) continue;
      v.valore += 1;
      v.ids.push(...x.ids);
      v.fusioni.push(x);
    }
    return voci;
  }

  /** Il feedback col numero scritto («4302», «#4302.1») → { numero, trovati: [fb], recente } o null se non è un numero. PURA. */
  function perNumero(feedbacks, scritto) {
    const m = /^\s*#?\s*(\d{1,9})(?:\.(\d{1,4}))?\s*$/.exec(String(scritto || ''));
    if (!m) return null;
    const [seq, sub] = [Number(m[1]), m[2] ? Number(m[2]) : 0];
    let massimo = 0;
    const trovati = [];
    for (const f of feedbacks || []) {
      const s = Number(f.seq) || 0;
      if (s > massimo) massimo = s;
      if (s === seq && (Number(f.subSeq) || 0) === sub) trovati.push(f);
    }
    return { numero: `${seq}${sub ? `.${sub}` : ''}`, trovati, recente: !trovati.length && seq > massimo };
  }

  global.SN_CONTI_GESTIONE = { PRIORITA, PASSI, GIORNI_IN_PICCOLO, code, oggi, fusioni, perNumero };
})(typeof globalThis !== 'undefined' ? globalThis : self);
