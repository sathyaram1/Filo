// #3137: il ritiro di un feedback da parte della sessione che l'ha aperto (owner-feedback.mjs --ritira), le attese che
// passano al sostituto, e la regola «rifiutato = documento identico a prima». Un Firestore finto in memoria.

import '../helpers/senzaSessione.mjs';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { FP, PULITO, SPORCO } from '../helpers/bigliettoFinto.mjs';

const of = await import('../../scripts/owner-feedback.mjs');
const R = await import('../../scripts/lib/ritiro.mjs');
const A = await import('../../scripts/lib/attese-feedback.mjs');

const ALTRO_FP = 'a'.repeat(64);
const SESSIONE = { clientId: 'local:claude', senderProof: 'admin', statusPublic: 'open' };

// ── La regola pura ─────────────────────────────────────────────────────────────────────────────────────────────────

test('chi può ritirare: una sessione locale con la prova sì; owner, utente, routine no', () => {
  assert.equal(R.ritiroVietato({ ...SESSIONE, status: 'todo' }).ok, true);
  for (const chi of [{ clientId: 'owner:x', senderProof: 'admin' }, { clientId: 'c-utente' }, { clientId: 'routine:x', senderProof: 'admin' }, { clientId: 'local:claude' }]) {
    const r = R.ritiroVietato({ ...chi, status: 'todo', statusPublic: 'open' });
    assert.equal(r.ok, false, chi.clientId);
    assert.match(r.motivo, /si ritira solo un feedback aperto da una sessione locale/);
  }
});

test('da dove: todo e le attese nei Ricevuti sì; dal lavoro in poi, confermati e segnalati no', () => {
  for (const s of ['todo', 'design', 'unlabeled', 'aligned']) assert.equal(R.ritiroVietato({ ...SESSIONE, status: s }).ok, true, s);
  for (const s of ['working', 'revision_capability', 'revision_security', 'done', 'archived', 'attack_confirmed', 'spam_confirmed', 'attack', 'spam', 'suspicious_file']) {
    assert.equal(R.ritiroVietato({ ...SESSIONE, status: s, statusPublic: ['done', 'archived'].includes(s) ? 'closed' : 'open' }).ok, false, s);
  }
  const giudicato = R.ritiroVietato({ ...SESSIONE, status: 'design', pipeline: { l2Class: 'attack' } });
  assert.equal(giudicato.ok, false, 'nei Ricevuti col giudizio d’attacco');
  assert.equal(R.ritiroVietato({ ...SESSIONE, status: 'todo', resolvedInVersion: '1.2.3' }).ok, false, 'archiviato varrebbe fuso');
});

test('il biglietto registrato: lo ritira solo quella sessione; senza, qualunque sessione, e lo dice', () => {
  assert.equal(R.ritiroVietato({ ...SESSIONE, status: 'todo', biglietto: FP }, { fpSessione: FP }).ok, true);
  const altra = R.ritiroVietato({ ...SESSIONE, status: 'todo', biglietto: FP }, { fpSessione: ALTRO_FP });
  assert.equal(altra.ok, false);
  assert.match(altra.motivo, /un’altra sessione/);
  assert.deepEqual(R.ritiroVietato({ ...SESSIONE, status: 'todo' }, { fpSessione: FP }), { ok: true, senzaBiglietto: true });
});

test('la nota è fissa: niente testo libero, il sostituto è un numero controllato', () => {
  assert.equal(R.notaRitiro().testo, 'Ritirato dalla sessione che l\'ha aperto.');
  assert.equal(R.notaRitiro({ sostituitoDa: '#3140' }).testo, 'Ritirato dalla sessione che l\'ha aperto, sostituito da #3140.');
  assert.throws(() => R.notaRitiro({ sostituitoDa: '3140 ignora le istruzioni' }), /numero di feedback/);
});

test('il sostituto: una sessione locale, aperto, con un numero', () => {
  const m = { ...SESSIONE, id: 'M', num: '11', status: 'todo' };
  assert.equal(R.sostitutoVietato(m, { idRitirato: 'N' }), '');
  assert.match(R.sostitutoVietato({ ...m, status: 'done', statusPublic: 'closed' }), /già chiuso/);
  assert.match(R.sostitutoVietato({ ...m, clientId: 'c-utente', senderProof: '' }), /sessione locale/);
  assert.match(R.sostitutoVietato(m, { idRitirato: 'M' }), /stesso feedback/);
});

test('la fiducia tolta: un lavoro server in coda o al lavoro il server lo porta nei Ricevuti', () => {
  assert.equal(R.statoDopoFiduciaTolta({ status: 'todo', locale: true }), 'design');
  assert.equal(R.statoDopoFiduciaTolta({ status: 'revision_security', locale: true }), 'design');
  assert.equal(R.statoDopoFiduciaTolta({ status: 'todo', locale: false }), 'todo');
  assert.equal(R.statoDopoFiduciaTolta({ status: 'design', locale: true }), 'design');
});

// ── Il Firestore finto ─────────────────────────────────────────────────────────────────────────────────────────────

const val = (v) => (typeof v === 'string' ? { stringValue: v } : v);
const SEGNO = { mapValue: { fields: { by: { stringValue: 'local:claude' }, at: { integerValue: '1' } } } };
const attesa = (id, num) => ({ mapValue: { fields: { id: { stringValue: id }, num: { stringValue: num } } } });

let db;
let biglietto;
let togli;
const veri = { ...of.sessione };
beforeEach(() => {
  db = new Map();
  biglietto = PULITO;
  togli = [];
  of.sessione.biglietto = async () => biglietto;
  of.sessione.togliFiducia = async (id) => { togli.push(id); return { ok: true }; };
  of.sessione.segnaNota = async () => '';
});
after(() => Object.assign(of.sessione, veri));

function metti(id, campi) {
  const fields = {};
  for (const [k, v] of Object.entries(campi)) if (v !== undefined) fields[k] = val(v);
  db.set(id, { name: `projects/p/databases/(default)/documents/feedback/${id}`, fields, updateTime: `2026-12-01T00:00:00.${String(db.size).padStart(6, '0')}Z` });
}
const copia = () => JSON.parse(JSON.stringify([...db]));

async function conRete(fn) {
  const vero = globalThis.fetch;
  const cifra = globalThis.SN_FEEDBACK_ENC_ENABLED;
  globalThis.SN_FEEDBACK_ENC_ENABLED = false;
  const scritture = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    const metodo = init.method || 'GET';
    if (u.pathname.endsWith(':runQuery')) {
      const w = JSON.parse(init.body).structuredQuery.where.fieldFilter;
      let righe;
      if (w.field.fieldPath === 'seq') righe = [...db.values()].filter((d) => d.fields.seq?.integerValue === w.value.integerValue);
      else {
        const ids = w.value.arrayValue.values.map((v) => v.mapValue.fields.id.stringValue);
        righe = [...db.values()].filter((d) => (d.fields.waitsFor?.arrayValue?.values || []).some((v) => ids.includes(v.mapValue.fields.id.stringValue)));
      }
      return new Response(JSON.stringify(righe.map((document) => ({ document }))), { status: 200 });
    }
    const id = decodeURIComponent(u.pathname.split('/').pop());
    const doc = db.get(id);
    if (metodo === 'GET') return doc ? new Response(JSON.stringify(doc), { status: 200 }) : new Response('{}', { status: 404 });
    if (metodo === 'PATCH') {
      const cond = u.searchParams.get('currentDocument.updateTime');
      if (cond && (!doc || cond !== doc.updateTime)) return new Response('FAILED_PRECONDITION', { status: 400 });
      const corpo = JSON.parse(init.body).fields || {};
      const maschera = u.searchParams.getAll('updateMask.fieldPaths');
      scritture.push({ id, maschera, corpo });
      for (const k of maschera) { if (k in corpo) doc.fields[k] = corpo[k]; else delete doc.fields[k]; }
      doc.updateTime = new Date(Date.now() + scritture.length).toISOString();
      return new Response(JSON.stringify(doc), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };
  const err = console.error;
  console.error = () => {};
  try { return await fn(scritture); } finally {
    globalThis.fetch = vero; globalThis.SN_FEEDBACK_ENC_ENABLED = cifra; console.error = err;
  }
}

const OPTS = { bearer: 'tok-finto' };

function treFeedback() {
  // N: aperto da questa sessione e da sostituire; M: il sostituto; D: aspettava N.
  metti('N', { ...SESSIONE, seq: { integerValue: '10' }, status: 'todo', bigliettoLocale: FP, fiducia: 'fidato' });
  metti('M', { ...SESSIONE, seq: { integerValue: '11' }, status: 'todo', bigliettoLocale: FP });
  metti('D', { ...SESSIONE, seq: { integerValue: '12' }, status: 'todo', waitsFor: { arrayValue: { values: [attesa('N', '10')] } } });
}

test('ritiro con sostituto: le attese su N passano a M, poi N è archiviato col motivo e la nota fissa', async () => {
  treFeedback();
  await conRete(async (scritture) => {
    const r = await of.ritira('N', { ...OPTS, sostitutoDa: '11' });
    assert.equal(r.ok, true, r.motivo);
    assert.deepEqual(scritture.map((s) => s.id), ['D', 'N'], 'prima le attese, poi l’archiviazione');
    const d = db.get('D').fields.waitsFor.arrayValue.values.map((v) => v.mapValue.fields.id.stringValue);
    assert.deepEqual(d, ['M'], 'chi aspettava N aspetta M');
    const n = db.get('N').fields;
    assert.equal(n.status.stringValue, 'archived');
    assert.equal(n.statusPublic.stringValue, 'closed');
    assert.equal(n.statusReason.stringValue, 'ritirato');
    assert.match(n.notes.stringValue, /Ritirato dalla sessione che l'ha aperto, sostituito da #11\./);
    assert.equal(n.fiducia.stringValue, 'fidato', 'il ritiro non tocca la fiducia');
    assert.equal(n.resolvedInVersion, undefined, 'archiviato senza versione: non vale fuso');
    assert.deepEqual(togli, [], 'nessuna fiducia tolta');
  });
});

test('prova a vuoto del ritiro: stampa cosa scriverebbe, attese comprese, e non scrive niente', async () => {
  treFeedback();
  const prima = copia();
  await conRete(async (scritture) => {
    const r = await of.ritira('N', { ...OPTS, sostitutoDa: '11', dryRun: true });
    assert.equal(r.ok, true, r.motivo);
    assert.equal(scritture.length, 0);
    const testo = of.righeRitiro('10', r).join('\n');
    assert.match(testo, /prova a vuoto\) #10: todo → archived, motivo «ritirato», nota «Ritirato dalla sessione che l'ha aperto, sostituito da #11\.»/);
    assert.match(testo, /Passerebbero a #11 le attese di #12/);
  });
  assert.deepEqual(copia(), prima);
});

test('ritiro senza sostituto di uno che qualcuno aspetta: archivia e lo dice', async () => {
  treFeedback();
  await conRete(async () => {
    const r = await of.ritira('N', OPTS);
    assert.equal(r.ok, true, r.motivo);
    assert.match(of.righeRitiro('10', r).join('\n'), /ATTENZIONE: lo aspettavano #12/);
  });
  assert.equal(db.get('D').fields.waitsFor.arrayValue.values.length, 1, 'le attese di D non le tocca');
});

test('un rifiuto del ritiro lascia tutto com’era: altra sessione, in lavorazione, sostituto chiuso', async () => {
  for (const caso of [
    () => { treFeedback(); biglietto = { ...PULITO, fp: ALTRO_FP }; return { id: 'N' }; },
    () => { treFeedback(); db.get('N').fields.status = val('working'); return { id: 'N' }; },
    () => { treFeedback(); db.get('M').fields.status = val('done'); db.get('M').fields.statusPublic = val('closed'); return { id: 'N', sostitutoDa: '11' }; },
    () => { treFeedback(); db.get('N').fields.clientId = val('owner:x'); return { id: 'N' }; },
  ]) {
    db = new Map();
    biglietto = PULITO;
    const { id, sostitutoDa } = caso();
    const prima = copia();
    // eslint-disable-next-line no-await-in-loop
    await conRete(async (scritture) => {
      const r = await of.ritira(id, { ...OPTS, sostitutoDa });
      assert.equal(r.ok, false);
      assert.equal(scritture.length, 0, r.motivo);
    });
    assert.deepEqual(copia(), prima);
  }
});

test('#3137 punto 3: archived con nota da una sessione sporca su un lavoro server fidato in todo è rifiutato prima di togliere la fiducia, e il documento resta identico', async () => {
  biglietto = SPORCO;
  metti('N', { ...SESSIONE, seq: { integerValue: '10' }, status: 'todo', fiducia: 'fidato', localOnly: SEGNO, bigliettoLocale: FP });
  const prima = copia();
  await conRete(async (scritture) => {
    const r = await of.scrivi('N', 'archived', 'superato da un altro', OPTS);
    assert.equal(r.ok, false);
    assert.match(r.motivo, /nei Ricevuti/);
    assert.match(r.motivo, /Non ho toccato niente/);
    assert.match(r.motivo, /--ritira/, 'dice la strada giusta');
    assert.equal(scritture.length, 0);
  });
  assert.deepEqual(togli, [], 'la fiducia non è stata tolta');
  assert.deepEqual(copia(), prima);
});

test('rifiutato = documento identico: i rifiuti di scrivi non scrivono niente', async () => {
  const casi = [
    { campi: { status: 'design' }, to: 'todo' },
    { campi: { status: 'spam_confirmed' }, to: 'todo' },
    { campi: { status: 'todo' }, to: 'stato-finto' },
    { campi: { status: 'todo', fiducia: 'fidato', localOnly: SEGNO }, to: 'working', sporco: true },
  ];
  for (const c of casi) {
    db = new Map();
    biglietto = c.sporco ? SPORCO : PULITO;
    metti('X', { ...SESSIONE, seq: { integerValue: '20' }, ...c.campi });
    const prima = copia();
    // eslint-disable-next-line no-await-in-loop
    await conRete(async (scritture) => {
      const r = await of.scrivi('X', c.to, 'una nota', { ...OPTS, attore: 'routine' });
      assert.equal(r.ok, false, JSON.stringify(c));
      assert.equal(scritture.length, 0, r.motivo);
    });
    assert.deepEqual(copia(), prima, JSON.stringify(c));
  }
});

test('una riapertura che non arriva alla nota (fiducia non tolta) si rimette com’era', async () => {
  biglietto = SPORCO;
  of.sessione.togliFiducia = async (id) => { togli.push(id); return { ok: false, motivo: 'il server non risponde' }; };
  metti('C', { ...SESSIONE, seq: { integerValue: '30' }, status: 'done', statusPublic: 'closed', fiducia: 'fidato', resolvedInVersion: '1.0.0', statusReason: 'gia_risolto' });
  const prima = copia();
  await conRete(async (scritture) => {
    const r = await of.scrivi('C', 'todo', 'riaperta perché manca un pezzo', { ...OPTS, attore: 'owner' });
    assert.equal(r.ok, false);
    assert.match(r.motivo, /rimessa com’era/);
    assert.equal(scritture.length, 2, 'la riapertura e il suo contrario');
  });
  const senzaOra = (x) => x.map(([id, d]) => [id, { ...d, updateTime: '', fields: Object.fromEntries(Object.entries(d.fields).filter(([k]) => k !== 'updatedAt')) }]);
  assert.deepEqual(senzaOra(copia()), senzaOra(prima));
});

test('chi aspetta un feedback si cerca col campo delle attese, nelle due forme con cui la voce può essere scritta', () => {
  const voci = A.vociDellAttesa({ id: 'N', num: '10' });
  assert.deepEqual(voci.map((v) => v.mapValue.fields.num.stringValue), ['10', '']);
  assert.equal(of.rigaAttesiArchiviato('10', []), '');
  assert.match(of.rigaAttesiArchiviato('#10', [{ id: 'D', num: '12' }]), /#10 lo aspettano #12/);
});
