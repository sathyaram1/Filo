// La sola testata di un feedback e di una domanda (#3140): campi che nessun altro scrive in parole sue, quindi la
// lettura non sporca il biglietto. Gli elenchi dei campi sono chiusi qui e non devono prendere testo libero
// (sentinella in tests/unit/testataFeedback.test.mjs); ogni valore si stampa solo se ha la forma attesa.

import { FIRESTORE_BASE } from './firestore-auth.mjs';
import { rigaAttesa, statiInRete, atteseDaCampo } from './stati-attese.mjs';
import '../../src/shared/feedbackStatus.js';
import '../../src/shared/feedbackAttese.js';

// Numero, stato, priorità, fiducia, attese, ramo: nient'altro arriva dal database.
export const CAMPI_TESTATA = Object.freeze(['seq', 'subSeq', 'status', 'priority', 'fiducia', 'waitsFor', 'branch']);
// Di una domanda: numero, stato, priorità, a quale feedback è legata.
export const CAMPI_TESTATA_DOMANDA = Object.freeze(['id', 'stato', 'priorita', 'collegamenti']);

const RAMO_RE = /^[A-Za-z0-9._/-]{1,200}$/;
const ID_DOMANDA_RE = /^D-\d{1,9}$/;
const PAROLA_RE = /^[a-z_]{1,40}$/;
const RIF_FEEDBACK_RE = /^(#?[1-9]\d{0,6}(\.\d{1,4})?|[A-Za-z0-9]{10,40})$/;

/** La riga della testata. Un valore che non si conosce è un trattino. PURA. */
export function testoTestata(t) {
  const x = t || {};
  const numero = x.seq ? `#${x.seq}${x.subSeq ? `.${x.subSeq}` : ''}` : '#-';
  const fiducia = x.fiducia === 'fidato' ? 'fidato' : x.fiducia === 'non_fidato' ? 'non fidato' : 'fiducia -';
  const righe = [`${numero} · stato «${x.status || '-'}» · priorità ${Number.isInteger(x.priority) ? x.priority : '-'} · ${fiducia} · ramo ${x.branch || '-'}`];
  const attese = Array.isArray(x.attese) ? x.attese : [];
  righe.push(attese.length ? `Aspetta: ${attese.map((w) => rigaAttesa(w)).join(', ')}.` : 'Non aspetta nessun feedback.');
  return righe.join('\n');
}

/**
 * Legge la testata di `id` con la maschera chiusa; `decifra` apre solo stato e priorità.
 * @returns {Promise<{ codice: number, errore?: string, testo?: string }>}
 */
export async function leggiTestata(id, { bearer, base = FIRESTORE_BASE, fetchImpl = fetch, decifra, seq = null } = {}) {
  const maschera = CAMPI_TESTATA.map((c) => `mask.fieldPaths=${c}`).join('&');
  const res = await fetchImpl(`${base}/feedback/${encodeURIComponent(id)}?${maschera}`, { headers: { Authorization: `Bearer ${bearer}` } });
  if (!res.ok) return { codice: res.status >= 500 ? 4 : 3, errore: `lettura fallita (${res.status})` };
  const f = (await res.json()).fields || {};
  const grezzi = { _id: String(id), status: f.status?.stringValue || '' };
  if (f.priority?.stringValue !== undefined) grezzi.priority = f.priority.stringValue;
  else if (f.priority?.integerValue !== undefined) grezzi.priority = Number(f.priority.integerValue);
  const aperti = await Promise.resolve().then(() => decifra(grezzi)).catch(() => ({}));
  const status = String((aperti && aperti.status) || '').trim();
  const priority = Number(aperti && aperti.priority);
  const fiducia = f.fiducia?.stringValue;
  const branch = String(f.branch?.stringValue || '');
  const ATT = globalThis.SN_FB_ATTESE;
  const attese = await statiInRete(ATT.atteseDi({ [ATT.CAMPO]: atteseDaCampo(f[ATT.CAMPO]) }), { bearer, base, fetchImpl, decifra });
  const t = {
    seq: Number(f.seq?.integerValue) || seq || null,
    subSeq: Number(f.subSeq?.integerValue) || 0,
    status: globalThis.SN_FB_STATUS.isCanonical(status) ? status : '',
    priority: Number.isInteger(priority) && priority >= 0 && priority <= 3 ? priority : null,
    fiducia: fiducia === 'fidato' || fiducia === 'non_fidato' ? fiducia : '',
    branch: RAMO_RE.test(branch) ? branch : branch ? '(nome con caratteri non ammessi, non stampato)' : '',
    attese,
  };
  return { codice: 0, testo: testoTestata(t) };
}

/** La testata di una domanda, coi soli campi di CAMPI_TESTATA_DOMANDA e nella loro forma. PURA. */
export function testataDomanda(d) {
  const x = d && typeof d === 'object' ? d : {};
  const feedback = (Array.isArray(x.collegamenti) ? x.collegamenti : [])
    .filter((c) => c && c.tipo === 'feedback' && RIF_FEEDBACK_RE.test(String(c.id || '')))
    .map((c) => String(c.id));
  return {
    id: ID_DOMANDA_RE.test(String(x.id || '')) ? String(x.id) : '?',
    stato: PAROLA_RE.test(String(x.stato || '')) ? String(x.stato) : '-',
    priorita: PAROLA_RE.test(String(x.priorita || '')) ? String(x.priorita) : '-',
    feedback,
  };
}

/** L'elenco delle domande in testata, una riga per domanda. PURA. */
export function testoTestataDomande(domande) {
  const lista = (Array.isArray(domande) ? domande : []).map(testataDomanda);
  if (!lista.length) return 'Nessuna domanda.';
  return lista.map((t) => `${t.id} · ${t.stato} · ${t.priorita} · ${t.feedback.length ? `legata a ${t.feedback.join(', ')}` : 'nessun feedback legato'}`).join('\n');
}
