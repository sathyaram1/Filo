// Le fotografie del giorno del server per le Statistiche feedback di Gestione (#3115): una query sulla raccolta, una
// lettura per giorno della finestra, mai la raccolta dei feedback. Alla pagina escono solo i campi noti
// (SN_FEEDBACK_ANDAMENTO.fotografiaDa). Prove: tests/unit/statisticheGiorni.test.mjs.

'use strict';

const { daFs } = require('./contatoriSomme');

const ATTESA_RETE_MS = 20000;

function crea(dip = {}) {
  const fetchFn = dip.fetch || ((...a) => fetch(...a));
  const rest = dip.rest || (() => (globalThis.SN_FEEDBACK && globalThis.SN_FEEDBACK.rest) || {});
  const A = () => globalThis.SN_FEEDBACK_ANDAMENTO;

  /** { dal, al } 'AAAA-MM-GG' → { giorni, letti }. Un intervallo storto o troppo lungo si rifiuta col suo numero. */
  async function leggi({ idToken, dal, al } = {}) {
    const AN = A();
    if (!AN) throw new Error('feedbackAndamento non caricato');
    if (!AN.GIORNO_RE.test(String(dal || '')) || !AN.GIORNO_RE.test(String(al || '')) || dal > al) {
      throw new Error('intervallo di giorni non valido');
    }
    const n = AN.giorniFra(dal, al).length;
    if (n > AN.GIORNI_MAX) throw new Error(`intervallo di ${n} giorni: al più ${AN.GIORNI_MAX}`);
    const { FIRESTORE_BASE, API_KEY } = rest();
    if (!FIRESTORE_BASE || !API_KEY) throw new Error('server non configurato');
    if (!idToken) throw new Error('Sessione scaduta: rifai l\'accesso.');
    const structuredQuery = {
      from: [{ collectionId: AN.COLLEZIONE }],
      where: { compositeFilter: { op: 'AND', filters: [
        { fieldFilter: { field: { fieldPath: 'giorno' }, op: 'GREATER_THAN_OR_EQUAL', value: { stringValue: dal } } },
        { fieldFilter: { field: { fieldPath: 'giorno' }, op: 'LESS_THAN_OR_EQUAL', value: { stringValue: al } } },
      ] } },
      orderBy: [{ field: { fieldPath: 'giorno' }, direction: 'ASCENDING' }],
      limit: n,
    };
    const res = await fetchFn(`${FIRESTORE_BASE}:runQuery?key=${API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ structuredQuery }),
      signal: AbortSignal.timeout(ATTESA_RETE_MS),
    });
    if (!res.ok) {
      let det = '';
      try { const j = await res.json(); det = (Array.isArray(j) ? j[0] : j)?.error?.status || ''; } catch (_) {}
      throw new Error(`fotografie ${res.status}${det ? ` ${det}` : ''}`);
    }
    const righe = ((await res.json()) || []).filter((r) => r && r.document);
    const giorni = [];
    for (const r of righe) {
      const f = AN.fotografiaDa(daFs({ mapValue: { fields: r.document.fields || {} } }));
      if (f && f.giorno >= dal && f.giorno <= al) giorni.push(f);
    }
    return { giorni, letti: righe.length };
  }

  return { leggi };
}

module.exports = { crea };
