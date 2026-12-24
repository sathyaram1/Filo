// Le partenze che l'owner cambia per tutti (#3072): campo `partenze` di config/models (percorso → valore), lo stesso
// documento dei modelli. Quello che arriva è un dato non fidato: vale solo ciò che passa SN_ELENCO_IMPOSTAZIONI.valida.
// Ogni cambio entra nel registro `partenzeRegistro` nella stessa scrittura. Prove: tests/unit/partenzeCanale.test.mjs.
'use strict';

const { randomUUID } = require('node:crypto');
const { FIRESTORE_BASE, API_KEY, toFsValue, fsDocToObject, leggiDoc } = require('./firestoreDoc');

const CAMPO = 'partenze';
const MODELS_DOC = 'config/models';
const REGISTRO = 'partenzeRegistro';
const PAGINA_REGISTRO = 50;

const Elenco = () => globalThis.SN_ELENCO_IMPOSTAZIONI;
const semplice = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const uguale = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Si valida una volta per documento: getSettings passa di qui a ogni lettura.
let vista = { grezze: undefined, valide: {}, scartate: [] };
function daGrezze(grezze) {
  if (vista.grezze === grezze) return vista;
  const valide = {};
  const scartate = [];
  for (const [percorso, valore] of Object.entries(semplice(grezze) ? grezze : {})) {
    const r = Elenco().valida(percorso, valore);
    if (r.ok) valide[percorso] = r.valore;
    else scartate.push({ percorso, valore, perche: r.perche });
  }
  if (grezze != null && !semplice(grezze)) scartate.push({ percorso: '', valore: grezze, perche: 'Le partenze non si leggono.' });
  vista = { grezze, valide, scartate };
  return vista;
}
const daDocumento = (doc) => daGrezze(semplice(doc) ? doc[CAMPO] : undefined);

// Dal documento in memoria, letto dalla copia su disco se la rete non ha ancora risposto: mai un'attesa.
const inVigore = () => daDocumento(require('./defaultsStore').documentoModelli());
function collega() { globalThis.SN_PARTENZE.fonte(() => inVigore().valide); }

const lato = (percorso, grezze) => (has(grezze, percorso)
  ? { valore: grezze[percorso] } : { valore: Elenco().partenzaDelCodice(percorso) ?? null, codice: true });
// Un percorso con dei punti è un nome solo dentro la mappa: Firestore lo vuole fra apici.
const campoDi = (percorso) => `${CAMPO}.\`${percorso}\``;
const nomeDoc = (percorso) => `${FIRESTORE_BASE.replace(/^https?:\/\/[^/]+(\/v1)?\//, '')}/${percorso}`;

async function chiama(url, idToken, opzioni = {}) {
  const res = await fetch(url, { ...opzioni, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` } });
  if (!res.ok) {
    console.warn('[Filo partenze]', res.status, (await res.text().catch(() => '')).slice(0, 300));
    throw new Error(res.status === 401 || res.status === 403
      ? 'Questo account non può cambiare le partenze.' : 'Il cambio non è arrivato al server: riprova fra poco.');
  }
  return res.json();
}

// Uno alla volta: due cambi insieme leggerebbero lo stesso «prima», e il registro direbbe il falso.
let coda = Promise.resolve();
function cambia(cosa, idToken) {
  const mio = coda.then(() => scrivi(cosa, idToken));
  coda = mio.catch(() => {});
  return mio;
}

// `valore` undefined: la voce torna alla partenza del codice. `annulla`: l'id della riga del registro che si disfa.
async function scrivi({ voce, valore: chiesto, annulla = '' }, idToken) {
  if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
  const togli = chiesto === undefined;
  if (!Elenco().voce(voce)) return { ok: false, error: 'Filo non conosce questa impostazione.' };
  const siti = Elenco().voce(voce).tipo === 'siti' && Array.isArray(chiesto) && chiesto.every((x) => typeof x === 'string');
  const valore = siti ? globalThis.SN_NOMI_SITO.ripulisciElenco(chiesto) : chiesto;
  const giudizio = Elenco().valida(voce, togli ? Elenco().partenzaDelCodice(voce) : valore);
  if (!togli && !giudizio.ok) return { ok: false, error: giudizio.perche };
  // Il valore di prima lo dice il server, non la copia in memoria: il registro deve dire il vero.
  const letto = await leggiDoc(MODELS_DOC, null, { pubblico: true, campi: [CAMPO] });
  if (!letto.risposto || !letto.doc) return { ok: false, error: 'Le partenze di adesso non si leggono: riprova fra poco.' };
  const grezze = semplice(letto.doc[CAMPO]) ? letto.doc[CAMPO] : {};
  // Una voce chiusa si può solo ripulire: un valore scartato rimasto nel documento non aspetta una versione nuova.
  if (!Elenco().aperta(voce) && !has(grezze, voce)) return { ok: false, error: giudizio.perche };
  const da = lato(voce, grezze);
  // Scrivere il valore del codice vuol dire tornare a seguirlo: resta giusto anche se una versione nuova lo cambia.
  const alCodice = togli || uguale(valore, Elenco().partenzaDelCodice(voce));
  const a = alCodice ? lato(voce, {}) : { valore };
  if (!!da.codice === !!a.codice && uguale(da.valore, a.valore)) return { ok: true, invariato: true };
  const id = randomUUID();
  const riga = { voce, da, a, ...(annulla ? { annulla } : {}) };
  await chiama(`${FIRESTORE_BASE}:commit?key=${API_KEY}`, idToken, {
    method: 'POST',
    body: JSON.stringify({ writes: [
      {
        update: { name: nomeDoc(MODELS_DOC), fields: { [CAMPO]: toFsValue(alCodice ? {} : { [voce]: valore }) } },
        updateMask: { fieldPaths: [campoDi(voce)] },
      },
      {
        update: { name: nomeDoc(`${REGISTRO}/${id}`), fields: toFsValue(riga).mapValue.fields },
        updateTransforms: [{ fieldPath: 'quando', setToServerValue: 'REQUEST_TIME' }],
        currentDocument: { exists: false },
      },
    ] }),
  });
  await require('./defaultsStore').refresh().catch(() => {});
  return { ok: true, id };
}

function rigaDalServer(d) {
  const o = fsDocToObject(d);
  const l = (x) => (semplice(x) ? { valore: x.valore, codice: x.codice === true } : { valore: null, codice: false });
  return {
    id: String(d.name || '').split('/').pop(),
    quando: (d.fields && d.fields.quando && d.fields.quando.timestampValue) || '',
    voce: String(o.voce || ''), da: l(o.da), a: l(o.a), annulla: String(o.annulla || ''),
  };
}

async function registro(idToken, { pagina = '' } = {}) {
  const q = new URLSearchParams({ key: API_KEY, pageSize: String(PAGINA_REGISTRO), orderBy: 'quando desc', ...(pagina ? { pageToken: pagina } : {}) });
  const json = await chiama(`${FIRESTORE_BASE}/${REGISTRO}?${q}`, idToken);
  return { righe: (json.documents || []).map(rigaDalServer), dopo: json.nextPageToken || '' };
}

async function annulla(id, idToken) {
  if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
  if (!/^[\w-]{1,64}$/.test(String(id || ''))) return { ok: false, error: 'Questo cambio non c\'è nel registro.' };
  const r = rigaDalServer(await chiama(`${FIRESTORE_BASE}/${REGISTRO}/${id}?key=${API_KEY}`, idToken));
  return cambia({ voce: r.voce, valore: r.da.codice ? undefined : r.da.valore, annulla: r.id }, idToken);
}

// Per la scheda della Gestione: ogni voce dell'elenco col valore che vale adesso, e quelle arrivate e scartate.
function perGestione() {
  const E = Elenco();
  const { valide, scartate } = inVigore();
  const gruppi = E.GRUPPI.map((g) => ({
    nome: g.nome,
    voci: g.voci.map((p) => {
      const v = E.voce(p);
      const codice = E.partenzaDelCodice(p);
      const chiusa = v.protetta || v.fuori || v.seguito || '';
      return {
        percorso: p, nome: E.nome(p), spiega: v.spiega,
        ...(chiusa ? { chiusa, protetta: !!v.protetta } : {
          tipo: v.tipo, codice, valore: has(valide, p) ? valide[p] : codice, cambiata: has(valide, p), codiceDetto: E.leggibile(p, codice),
          ...(v.tipo === 'scelta' ? { valori: v.valori.map((x) => ({ valore: x, nome: E.leggibile(p, x) })) } : {}),
          ...(v.tipo === 'numero' ? { min: v.min, max: v.max, passo: v.passo, vuoto: !!v.vuoto } : {}),
          ...(v.tipo === 'voce' ? { valori: vociNaturali(p) } : {}),
        }),
      };
    }),
  }));
  return { gruppi, scartate: scartate.map((s) => ({ ...s, nome: E.voce(s.percorso) ? E.nome(s.percorso) : s.percorso, detto: String(JSON.stringify(s.valore)) })) };
}

function vociNaturali(p) {
  const T = globalThis.SN_TTS_VOICES;
  const ids = T ? T.allVoices().map((v) => v.id) : [];
  return ['', ...ids].map((x) => ({ valore: x, nome: Elenco().leggibile(p, x) }));
}

// Le righe del registro come si leggono: il nome della voce e i due valori in parole.
function inParole(r) {
  const E = Elenco();
  const detto = (l) => `${E.leggibile(r.voce, l.valore)}${l.codice ? ' (codice)' : ''}`;
  return { ...r, nome: E.nome(r.voce), daDetto: detto(r.da), aDetto: detto(r.a) };
}

module.exports = { CAMPO, REGISTRO, daDocumento, inVigore, collega, cambia, annulla, registro, perGestione, inParole };
