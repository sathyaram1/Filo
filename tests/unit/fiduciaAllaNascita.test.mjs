// #3143: chi apre un feedback da una sessione locale sa alla nascita se nasce fidato, perché no, e se «Segna fidato»
// potrà farlo fidato; prima lo scopriva l'owner al clic («Resta non fidato»). La regola delle radici la prova il server
// (filo-security, nascita-ignota-3143).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avvisoDiNascita, leggiNascita, nascitaDaCampi, perche } from '../../scripts/lib/fiducia-alla-nascita.mjs';

const SCRIPT = await import('../../scripts/claude-feedback.mjs');
SCRIPT.credenziale.ottieni = async () => ({ idToken: 'tok-test' });
SCRIPT.ambiente.routine = () => false;
const FB = globalThis.SN_FEEDBACK;

const campi = (fiducia, radici) => ({ fields: Object.assign(fiducia ? { fiducia: { stringValue: fiducia } } : {}, radici ? { radici: { arrayValue: { values: radici.map((r) => ({ stringValue: r })) } } } : {}) });
const risposta = (status, corpo) => ({ ok: status >= 200 && status < 300, status, json: async () => corpo });
const MOTIVO_IGNOTA = 'ripreso il ramo claude/x: scritto da un biglietto sporco, o con un buco';
const sporco = (voci) => ({ fp: 'f'.repeat(64), fiducia: 'non_fidato', stato: { sporcatoDa: voci } });

test('leggiNascita aspetta che il server scriva la fiducia, poi la dice con le radici', async () => {
  const risposte = [risposta(200, campi(null, null)), risposta(200, campi('non_fidato', ['ignota', 'web:#abc']))];
  let dormite = 0;
  const visti = [];
  const n = await leggiNascita('id1', 'tok', {
    base: 'https://esempio.test/documents',
    fetchImpl: async (url, opts) => { visti.push([url, opts.headers.Authorization]); return risposte.shift(); },
    dormi: async () => { dormite += 1; },
  });
  assert.deepEqual(n, { fiducia: 'non_fidato', radici: ['ignota', 'web:#abc'] });
  assert.equal(dormite, 1);
  assert.match(visti[0][0], /\/feedback\/id1$/);
  assert.equal(visti[0][1], 'Bearer tok');
});

test('leggiNascita: oltre il tetto o davanti a un rifiuto torna null, senza restare appesa', async () => {
  let t = 0;
  const n = await leggiNascita('id1', 'tok', {
    fetchImpl: async () => risposta(200, campi(null, null)), attesaMs: 3000, passoMs: 1000,
    ora: () => t, dormi: async (ms) => { t += ms; },
  });
  assert.equal(n, null);
  assert.ok(t <= 3000, `ha aspettato oltre il tetto: ${t}`);
  let chiamate = 0;
  assert.equal(await leggiNascita('id1', 'tok', { fetchImpl: async () => { chiamate += 1; return risposta(403, {}); }, dormi: async () => {} }), null);
  assert.equal(chiamate, 1, 'un rifiuto non si riprova');
  assert.equal(nascitaDaCampi({ fiducia: { stringValue: 'boh' } }), null);
});

test('#4388: fidato dopo il web, o senza biglietto, dice che non vale come scritto dall’owner e perché', () => {
  const nato = { fiducia: 'fidato', radici: ['web:#1'] };
  const web = /^Nasce fidato: niente giudici\. Non vale come scritto dall’owner, perché la sessione ha letto il web/;
  const fp = 'f'.repeat(64);
  assert.match(avvisoDiNascita({ nato, biglietto: { fp, fiducia: 'fidato', stato: { lettureEsterne: true } } }), web);
  assert.match(avvisoDiNascita({ nato, biglietto: { fp, fiducia: 'fidato', esterneInAttesa: 1 } }), web);
  assert.match(avvisoDiNascita({ nato, biglietto: null }), /non trovo il biglietto/);
  assert.equal(avvisoDiNascita({ nato, biglietto: { fp, fiducia: 'fidato', stato: {} } }), 'Nasce fidato: niente giudici.');
});

test('l’avviso dice che «Segna fidato» lo fa fidato, e perché nasce non fidato', () => {
  const b = sporco([{ motivo: 'letta D-181', radici: ['esterno:#1'] }, { motivo: 'WebFetch pagina', radici: ['web:#2'] }]);
  const a = avvisoDiNascita({ nato: { fiducia: 'non_fidato', radici: ['feedback:x', 'web:#2'] }, biglietto: b });
  assert.match(a, /^Nasce non fidato perché la sessione ha letto «WebFetch pagina»; «letta D-181»/);
  assert.match(a, /Segna fidato» lo fa fidato/);
  assert.doesNotMatch(a, /nessun timbro/);
  assert.equal(avvisoDiNascita({ nato: { fiducia: 'fidato', radici: [] }, biglietto: b }), 'Nasce fidato: niente giudici.');
});

test('il perché: senza biglietto, con lo sporco rimasto sul PC, con più letture di quante se ne dicono', () => {
  assert.match(perche(null), /non trovo il biglietto/);
  assert.match(perche({ fp: 'f'.repeat(64), inAttesa: 1 }), /non l’ha ancora ricevuta/);
  const tante = sporco(['a', 'b', 'c', 'd', 'e'].map((m) => ({ motivo: `letto ${m}`, radici: [] })));
  assert.match(perche(tante), /«letto e»; «letto d»; «letto c» e altre 2 cose$/);
  const lungo = perche(sporco([{ motivo: 'x'.repeat(400), radici: [] }]));
  assert.ok(lungo.includes('…') && lungo.length < 220, `un motivo lungo si accorcia e si vede: ${lungo.length}`);
});

test('il server non ha ancora scritto: lo dice, con quello che il biglietto fa aspettare', () => {
  assert.match(avvisoDiNascita({ nato: null, biglietto: { fp: 'f'.repeat(64), fiducia: 'fidato' } }), /non ha ancora scritto.*nasce fidato/);
  assert.match(avvisoDiNascita({ nato: null, biglietto: null }), /nasce non fidato/);
});

test('claude-feedback dice alla nascita la fiducia che il server ha scritto, col perché', async () => {
  const origSubmit = FB.submit;
  const origLeggi = SCRIPT.nascita.leggi;
  const righe = [];
  const origLog = console.log;
  const chiesti = [];
  FB.submit = async () => ({ id: 'nuovo', seq: 3138, senderProof: 'admin' });
  SCRIPT.nascita.leggi = async (id, tok) => { chiesti.push([id, tok]); return { fiducia: 'non_fidato', radici: ['ignota', 'feedback:nuovo'] }; };
  console.log = (...a) => righe.push(a.join(' '));
  try {
    assert.equal(await SCRIPT.main(['T', 'X', '--non-locale']), SCRIPT.EXIT.FATTO);
  } finally { FB.submit = origSubmit; SCRIPT.nascita.leggi = origLeggi; console.log = origLog; }
  assert.deepEqual(chiesti, [['nuovo', 'tok-test']], 'rilegge il feedback appena aperto, col token dell’owner');
  const testo = righe.join('\n');
  assert.match(testo, /#3138 aperto/);
  assert.match(testo, /Nasce non fidato, con una provenienza che il server non sa nominare/);
  assert.match(testo, /Resta non fidato/);
});
