// Il contatore dei numeri dei feedback (counters/feedbackSeq) e il numero più alto davvero dato. Lo scrivono l'owner e il
// server: a chi manda senza account il numero lo assegna la funzione d'invio (#1440). Si usa da SN_FEEDBACK, che lo carica
// quando serve. Prove: tests/unit/contatoreNumeroAnonimo.test.mjs, tests/unit/feedbackPublicViewRest.test.mjs.

(function (global) {
  'use strict';

  const COUNTERS_COLLECTION = 'counters';
  const SEQ_COUNTER = 'feedbackSeq';
  const SEQ_RETRIES = 5;

  const FB = () => global.SN_FEEDBACK;
  const urlContatore = () => `${FB().rest.FIRESTORE_BASE}/${COUNTERS_COLLECTION}/${SEQ_COUNTER}`;
  const chiave = () => FB().rest.API_KEY;

  // Il numero di un feedback creato dall'owner con la sua credenziale. `null` invece di un errore quando il contatore non
  // c'è: meglio un feedback senza numero che un invio bloccato.
  async function nextSeq({ idToken = '' } = {}) {
    const docUrl = urlContatore();
    const auth = idToken ? { Authorization: `Bearer ${idToken}` } : {};
    for (let attempt = 0; attempt < SEQ_RETRIES; attempt++) {
      const res = await fetch(`${docUrl}?key=${chiave()}`);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`firestore nextSeq fallito (${res.status})`);
      const doc = await res.json();
      const current = Number(FB().fromFsValue(doc.fields?.value));
      const next = (Number.isInteger(current) && current > 0 ? current : 0) + 1;
      const qs = [
        'updateMask.fieldPaths=value',
        `currentDocument.updateTime=${encodeURIComponent(doc.updateTime || '')}`,
        `key=${chiave()}`,
      ].join('&');
      const w = await fetch(`${docUrl}?${qs}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...auth },
        body: JSON.stringify({ fields: { value: { integerValue: String(next) } } }),
      });
      if (w.ok) return next;
      // 400/409/412: qualcun altro ha scritto nel frattempo, si rilegge e si riprova.
      if (w.status === 400 || w.status === 409 || w.status === 412) continue;
      throw new Error(`firestore nextSeq fallito (${w.status})`);
    }
    return null;
  }

  // La prova del mittente (#595) la scrivono solo l'owner e il server: gemello di SENDER_PROOFS in feedbackThread.js.
  // `seqDalServer` lo scrive solo il server, sui numeri che ha dato lui a chi manda senza account (#1440).
  const PROVE_MITTENTE = ['admin', 'server'];
  const provato = (r) => !!r && (PROVE_MITTENTE.includes(r.senderProof) || r.seqDalServer === true);

  const interoPositivo = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : 0; };

  // Il `seq` più alto fra le righe che nessuno può essersi scelto: l'unico che può ALZARE il contatore (#923).
  function maxSeqProvato(rows) {
    let max = 0;
    for (const r of Array.isArray(rows) ? rows : []) if (provato(r)) max = Math.max(max, interoPositivo(r.seq));
    return max;
  }

  // I numeri senza prova sono di prima che li desse il server: quelli veri venivano dallo stesso contatore, e stanno
  // attaccati agli altri. Oltre un vuoto così grande il numero se l'è scelto chi mandava, e non regge il contatore.
  const VUOTO_MAX = 1000;

  /**
   * Il numero più alto davvero dato, fra le righe passate: quello provato, più quelli senza prova che lo seguono senza
   * un vuoto oltre VUOTO_MAX (#1440). Senza nemmeno un numero provato non c'è un appiglio, e vale il più alto. 0 = nessuno. PURA.
   */
  function maxSeqVero(rows) {
    const base = maxSeqProvato(rows);
    const altri = (Array.isArray(rows) ? rows : []).map((r) => interoPositivo(r && r.seq)).filter((n) => n > base).sort((a, b) => a - b);
    if (!base) return altri.length ? altri[altri.length - 1] : 0;
    let vero = base;
    for (const n of altri) {
      if (n - vero > VUOTO_MAX) break;
      vero = n;
    }
    return vero;
  }

  // Quasi sempre il primo numero ha la prova e la domanda costa poche letture; le pagine dopo servono solo se in cima
  // c'è una fila di numeri scelti da chi mandava.
  const PRIMA_PAGINA = 10;
  const PAGINA = 300;
  const PAGINE_MAX = 10;

  /**
   * Il numero più alto davvero dato, chiesto al server con le credenziali dell'owner: i feedback caricati sono solo i più
   * recenti per data. È il pavimento del contatore, mai il numero a cui alzarlo (vedi ensureSeqCounter). `null` = non si sa.
   */
  async function maxSeq({ idToken = '', timeoutMs = 0 } = {}) {
    const { fromFsValue, rest, configPublic } = FB();
    const headers = { 'Content-Type': 'application/json' };
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    const controller = timeoutMs > 0 && typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => { try { controller.abort(); } catch (_) {} }, timeoutMs) : null;
    const rows = [];
    try {
      for (let i = 0; i < PAGINE_MAX; i++) {
        const limit = i ? PAGINA : PRIMA_PAGINA;
        const structuredQuery = {
          from: [{ collectionId: configPublic.collection }],
          select: { fields: ['seq', 'senderProof', 'seqDalServer'].map((fieldPath) => ({ fieldPath })) },
          orderBy: [
            { field: { fieldPath: 'seq' }, direction: 'DESCENDING' },
            { field: { fieldPath: '__name__' }, direction: 'DESCENDING' },
          ],
          limit,
        };
        const ultima = rows[rows.length - 1];
        if (ultima) structuredQuery.startAt = { before: false, values: [ultima.grezzo, { referenceValue: ultima.nome }] };
        const res = await fetch(`${rest.FIRESTORE_BASE}:runQuery?key=${rest.API_KEY}`, {
          method: 'POST', headers, body: JSON.stringify({ structuredQuery }), ...(controller ? { signal: controller.signal } : {}),
        });
        if (!res.ok) {
          const t = await res.text().catch(() => '');
          throw new Error(`firestore maxSeq fallito (${res.status}): ${t.slice(0, 200)}`);
        }
        const arr = await res.json();
        const docs = (Array.isArray(arr) ? arr : []).filter((r) => r && r.document).map((r) => r.document);
        for (const d of docs) {
          const f = d.fields || {};
          rows.push({ nome: d.name, grezzo: f.seq, seq: fromFsValue(f.seq), senderProof: fromFsValue(f.senderProof), seqDalServer: fromFsValue(f.seqDalServer) });
        }
        if (docs.length < limit || rows.some(provato)) return maxSeqVero(rows) || null;
      }
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // Rimette il contatore in pari; solo owner (token admin). Torna il valore in vigore.
  // `provato` lo ALZA (o lo crea): un seq con la prova o assegnato da chi chiama (#923).
  // `opts.pavimento` lo ABBASSA: il numero più alto davvero dato (maxSeq, maxSeqVero su TUTTE le righe; mai i soli
  // caricati), perché sotto si riuserebbero numeri già dati. Si scende solo oltre SEQ_LOWER_MARGIN: un invio fra lettura
  // e scrittura è una corsa, e un numero saltato vale meno di due uguali.
  const SEQ_LOWER_MARGIN = 10;

  async function ensureSeqCounter(alzaA, opts = {}) {
    const alza = Math.max(0, Math.trunc(Number(alzaA) || 0));
    const p = Math.trunc(Number(opts.pavimento));
    const pavimento = Number.isInteger(p) && p > 0 ? Math.max(p, alza) : null;
    const docUrl = urlContatore();
    const headers = { 'Content-Type': 'application/json' };
    if (opts.idToken) headers.Authorization = `Bearer ${opts.idToken}`;
    // La lettura del contatore è pubblica: qui il token non serve.
    const res = await fetch(`${docUrl}?key=${chiave()}`);
    let current = -1;
    if (res.ok) {
      const doc = await res.json();
      const v = Number(FB().fromFsValue(doc.fields?.value));
      current = Number.isInteger(v) ? v : -1;
    } else if (res.status !== 404) {
      throw new Error(`firestore contatore non leggibile (${res.status})`);
    }
    let value = null;
    if (current < 0) {
      // Un contatore che manca rinasce oltre ogni numero dato: dal solo provato i prossimi invii riprenderebbero numeri
      // già dati a chi non ha la prova (#923). Senza il massimo vero non lo si crea.
      const tetto = pavimento !== null ? pavimento : await maxSeq({ idToken: opts.idToken || '' });
      value = Math.max(alza, Number.isInteger(tetto) ? tetto : 0);
      if (!(value > 0)) return current;
    } else if (alza > 0 && current < alza) value = alza;
    else if (pavimento !== null && current - pavimento >= SEQ_LOWER_MARGIN) value = pavimento;
    if (value === null) return current;
    const w = await fetch(`${docUrl}?updateMask.fieldPaths=value&key=${chiave()}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ fields: { value: { integerValue: String(value) } } }),
    });
    if (!w.ok) {
      const t = await w.text().catch(() => '');
      throw new Error(`firestore contatore non scritto (${w.status}): ${t.slice(0, 200)}`);
    }
    return value;
  }

  global.SN_FEEDBACK_CONTATORE = { nextSeq, maxSeq, maxSeqProvato, maxSeqVero, ensureSeqCounter, VUOTO_MAX };
})(typeof globalThis !== 'undefined' ? globalThis : self);
