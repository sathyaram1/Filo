// Le letture degli aggiornamenti su Firestore, pubbliche e senza credenziali: l'àncora delle release (#1501) e l'elenco
// delle versioni ritirate (#2120). Non scrive e non decide: le regole stanno in aggiornamentoRegole.js.
// Prove: tests/unit/aggiornamentoTag.test.mjs, tests/unit/versioniRitirate.test.mjs.
'use strict';

const R = require('./aggiornamentoRegole');

const TETTO_MS = 15000;
const PAGINA_ANCORE = 300;

// La sessione di rete di electron-updater (NET_SESSION_NAME): proxy e filtri sono quelli con cui ha letto GitHub, così
// una rete che lascia passare l'aggiornamento lascia passare anche la sua àncora.
function richiestaRete(url, opzioni) {
  try {
    const { session } = require('electron');
    const ses = session && session.fromPartition('electron-updater', { cache: false });
    if (ses && typeof ses.fetch === 'function') return ses.fetch(url, opzioni);
  } catch (_) {}
  return fetch(url, opzioni);
}

async function chiediFirestore(url, richiesta, tettoMs = TETTO_MS) {
  const ctrl = new AbortController();
  let timer;
  const tempo = new Promise((_, no) => {
    timer = setTimeout(() => { ctrl.abort(); no(new Error('tempo scaduto')); }, tettoMs);
  });
  try {
    const res = await Promise.race([richiesta(url, { signal: ctrl.signal }), tempo]);
    if (res.status === 404) return { stato: 404, json: null };
    if (!res.ok) return null;
    return { stato: 200, json: await Promise.race([res.json(), tempo]) };
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function indirizzo(percorso) {
  const { FIRESTORE_BASE, API_KEY } = require('./services/firestoreDoc');
  return { base: `${FIRESTORE_BASE}/${percorso}`, chiave: `key=${encodeURIComponent(API_KEY)}` };
}

// Il documento del tag; se non c'è, se la raccolta ha almeno un'àncora (la forma dell'esito: R.esitoAncora).
async function leggiAncora(tag, richiesta = richiestaRete) {
  const { base, chiave } = indirizzo(R.COLLEZIONE_ANCORE);
  const doc = await chiediFirestore(`${base}/${encodeURIComponent(String(tag))}?${chiave}`, richiesta);
  if (!doc) return { letta: false };
  if (doc.stato === 200) return { letta: true, impronte: R.impronteDellAncora(doc.json), altre: true };
  const elenco = await chiediFirestore(`${base}?pageSize=1&mask.fieldPaths=versione&${chiave}`, richiesta);
  if (!elenco || elenco.stato !== 200) return { letta: false };
  const docs = elenco.json && elenco.json.documents;
  return { letta: true, impronte: null, altre: Array.isArray(docs) && docs.length > 0 };
}

// Le versioni pubblicate, dalla più nuova: quelle con un'àncora. null se una pagina non si legge, mai un elenco a metà.
async function leggiPubblicate(richiesta = richiestaRete) {
  const { base, chiave } = indirizzo(R.COLLEZIONE_ANCORE);
  const versioni = [];
  let pagina = '';
  do {
    const r = await chiediFirestore(`${base}?pageSize=${PAGINA_ANCORE}&mask.fieldPaths=versione${pagina && `&pageToken=${encodeURIComponent(pagina)}`}&${chiave}`, richiesta);
    if (!r || r.stato !== 200) return null;
    for (const d of (r.json && r.json.documents) || []) versioni.push(R.versionePulita(String(d.name || '').split('/').pop()));
    pagina = (r.json && r.json.nextPageToken) || '';
  } while (pagina);
  return R.ordinate(versioni.filter(Boolean));
}

// L'elenco delle ritirate; null se non si legge. Il documento assente è una risposta: nessuna versione ritirata.
async function leggiRitirate(tettoMs = TETTO_MS, richiesta = richiestaRete) {
  const { base, chiave } = indirizzo(R.DOC_RITIRATE);
  const r = await chiediFirestore(`${base}?${chiave}`, richiesta, tettoMs);
  return r ? R.ritirateDelDocumento(r.json) : null;
}

module.exports = { leggiAncora, leggiPubblicate, leggiRitirate, richiestaRete };
