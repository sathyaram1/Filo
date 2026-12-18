// Verifica #3137 giro 1: il ritiro dai Ricevuti di un feedback appena nato da una sessione sporca, e la sostituzione in un
// passo da feedback:apri con il ritiro vero (non finto), su un Firestore in memoria che confronta le attese come Firestore:
// la voce intera { id, num }, non il solo id. Il database vero non si tocca.
import '../../helpers/senzaSessione.mjs';
import { test, expect } from '@playwright/test';
import { FP, SPORCO } from '../../helpers/bigliettoFinto.mjs';

const of = await import('../../../scripts/owner-feedback.mjs');
const S = await import('../../../scripts/claude-feedback.mjs');

const SESSIONE = { clientId: 'local:claude', senderProof: 'admin', statusPublic: 'open' };
const val = (v) => (typeof v === 'string' ? { stringValue: v } : v);
const attesa = (id, num) => ({ mapValue: { fields: { id: { stringValue: id }, num: { stringValue: num } } } });
// Uguaglianza di valori Firestore come la fa il server: le mappe per chiave, a prescindere dall'ordine.
const canon = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));

let db;
let tick = 0;
function metti(id, campi) {
  const fields = {};
  for (const [k, v] of Object.entries(campi)) if (v !== undefined) fields[k] = val(v);
  db.set(id, { name: `projects/p/databases/(default)/documents/feedback/${id}`, fields, updateTime: `2026-12-01T00:00:00.${String(++tick).padStart(6, '0')}Z` });
}
const copia = () => JSON.parse(JSON.stringify([...db]));

// `cifraLaNascita`: la nascita vuole la cifratura accesa (senza non parte); dopo si spegne, per leggere le note in chiaro.
async function conRete(fn, { cifraLaNascita = false } = {}) {
  const vero = globalThis.fetch;
  const cifra = globalThis.SN_FEEDBACK_ENC_ENABLED;
  globalThis.SN_FEEDBACK_ENC_ENABLED = cifraLaNascita;
  const scritture = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    const metodo = init.method || 'GET';
    if (u.hostname.includes('firebasestorage') && metodo === 'POST') return new Response(JSON.stringify({ downloadTokens: 'tok' }), { status: 200 });
    if (u.pathname.endsWith(':commit')) {
      const w = JSON.parse(init.body).writes[0].update;
      const id = w.name.split('/').pop();
      db.set(id, { name: w.name, fields: { ...w.fields, senderProof: { stringValue: 'admin' } }, updateTime: new Date(Date.now() + (++tick)).toISOString() });
      scritture.push({ id, nascita: true });
      globalThis.SN_FEEDBACK_ENC_ENABLED = false;
      return new Response(JSON.stringify({ writeResults: [{}] }), { status: 200 });
    }
    if (u.pathname.endsWith(':runQuery')) {
      const w = JSON.parse(init.body).structuredQuery.where.fieldFilter;
      let righe;
      if (w.field.fieldPath === 'seq') righe = [...db.values()].filter((d) => d.fields.seq && String(d.fields.seq.integerValue) === String(w.value.integerValue));
      else {
        const cercate = w.value.arrayValue.values.map(canon);
        righe = [...db.values()].filter((d) => (d.fields[w.field.fieldPath]?.arrayValue?.values || []).some((v) => cercate.includes(canon(v))));
      }
      return new Response(JSON.stringify(righe.map((document) => ({ document }))), { status: 200 });
    }
    if (!u.hostname.includes('firestore')) return new Response('{}', { status: 404 });
    const id = decodeURIComponent(u.pathname.split('/').pop());
    const doc = db.get(id);
    if (metodo === 'GET') return doc ? new Response(JSON.stringify(doc), { status: 200 }) : new Response('{}', { status: 404 });
    if (metodo === 'PATCH') {
      const cond = u.searchParams.get('currentDocument.updateTime');
      if (cond && (!doc || cond !== doc.updateTime)) return new Response('FAILED_PRECONDITION', { status: 400 });
      const corpo = JSON.parse(init.body).fields || {};
      const maschera = u.searchParams.getAll('updateMask.fieldPaths');
      scritture.push({ id, maschera });
      for (const k of maschera) { if (k in corpo) doc.fields[k] = corpo[k]; else delete doc.fields[k]; }
      doc.updateTime = new Date(Date.now() + (++tick)).toISOString();
      return new Response(JSON.stringify(doc), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };
  const righe = { out: [], err: [] };
  const [log, err, warn] = [console.log, console.error, console.warn];
  console.log = (...a) => righe.out.push(a.join(' '));
  console.error = (...a) => righe.err.push(a.join(' '));
  console.warn = () => {};
  try { return await fn(scritture, righe); } finally {
    globalThis.fetch = vero; globalThis.SN_FEEDBACK_ENC_ENABLED = cifra;
    console.log = log; console.error = err; console.warn = warn;
  }
}

const veri = { sessione: { ...of.sessione }, cred: S.credenziale.ottieni, nascita: S.nascita.leggi, routine: S.ambiente.routine };
let togli;
test.beforeEach(() => {
  db = new Map();
  togli = [];
  of.sessione.biglietto = async () => SPORCO;
  of.sessione.togliFiducia = async (id) => { togli.push(id); return { ok: true }; };
  of.sessione.segnaNota = async () => '';
  S.credenziale.ottieni = async () => ({ idToken: 'tok-finto' });
  S.nascita.leggi = async () => null;
  S.ambiente.routine = () => false;
});
test.afterEach(() => {
  Object.assign(of.sessione, veri.sessione);
  S.credenziale.ottieni = veri.cred; S.nascita.leggi = veri.nascita; S.ambiente.routine = veri.routine;
});

for (const stato of ['unlabeled', 'design', 'aligned']) {
  test(`appena nato da una sessione sporca, in «${stato}» nei Ricevuti: la sessione che l'ha aperto lo ritira`, async () => {
    metti('N', { ...SESSIONE, seq: { integerValue: '40' }, status: stato, bigliettoDelSegno: FP });
    await conRete(async () => {
      const r = await of.ritira('N', { bearer: 'tok' });
      expect(r.ok, r.motivo).toBe(true);
    });
    const n = db.get('N').fields;
    expect(n.status.stringValue).toBe('archived');
    expect(n.statusReason.stringValue).toBe('ritirato');
    expect(n.notes.stringValue).toContain("Ritirato dalla sessione che l'ha aperto.");
    expect(togli).toEqual([]);
  });
}

test('il feedback di un utente nei Ricevuti non si ritira, e resta com’era', async () => {
  metti('U', { clientId: 'c-utente', status: 'unlabeled', statusPublic: 'open', seq: { integerValue: '41' } });
  const prima = copia();
  await conRete(async (scritture) => {
    const r = await of.ritira('U', { bearer: 'tok' });
    expect(r.ok).toBe(false);
    expect(scritture.length).toBe(0);
  });
  expect(copia()).toEqual(prima);
});

test('feedback:apri --sostituisce col ritiro vero: nasce il nuovo con l’allegato, il vecchio è ritirato e chi lo aspettava aspetta il nuovo', async () => {
  db = new Map();
  db.set('feedbackSeq', { name: 'projects/p/databases/(default)/documents/counters/feedbackSeq', fields: { value: { integerValue: '49' } }, updateTime: '2026-12-01T00:00:00.000000Z' });
  metti('N', { ...SESSIONE, seq: { integerValue: '45' }, status: 'unlabeled', bigliettoDelSegno: FP });
  metti('D', { clientId: 'owner:x', senderProof: 'admin', seq: { integerValue: '46' }, status: 'todo', statusPublic: 'open', waitsFor: { arrayValue: { values: [attesa('N', '45')] } } });
  const { writeFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { cartellaTemporanea, togliCartella } = await import('../../helpers/percorsi.mjs');
  const dir = cartellaTemporanea('verifica-3137-');
  writeFileSync(join(dir, 'spec.md'), '# la spec\n');
  try {
    await conRete(async (scritture, righe) => {
      const codice = await S.main(['Titolo nuovo', 'Testo nuovo', '--locale', '--sostituisce', '45', '--allega', join(dir, 'spec.md')]);
      expect(codice, righe.err.join('\n')).toBe(S.EXIT.FATTO);
      expect(scritture.filter((s) => s.nascita).length).toBe(1);
    }, { cifraLaNascita: true });
  } finally { togliCartella(dir); }
  const nuovo = [...db.entries()].find(([, d]) => d.fields.seq?.integerValue === '50');
  expect(nuovo, 'il nuovo è nato col numero 50').toBeTruthy();
  expect(nuovo[1].fields.files.arrayValue.values.length).toBe(1);
  const n = db.get('N').fields;
  expect(n.status.stringValue).toBe('archived');
  expect(n.statusReason.stringValue).toBe('ritirato');
  expect(n.notes.stringValue).toContain('sostituito da #50');
  const d = db.get('D').fields.waitsFor.arrayValue.values.map((v) => [v.mapValue.fields.id.stringValue, v.mapValue.fields.num.stringValue]);
  expect(d).toEqual([[nuovo[0], '50']]);
  expect(togli).toEqual([]);
});
