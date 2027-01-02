// La sola lettura del server vista dall'app (#2825): un feedback mandato mentre è accesa non perde niente per strada
// (firma, numero, titolo, allegati ricaricati a ogni giro), resta nella coda vera e parte da solo quando si spegne.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ingressoFinto } from '../helpers/ingressoFinto.mjs';

const require = createRequire(import.meta.url);
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src');
require(join(SRC, 'shared', 'feedbackPublicKey.js'));
require(join(SRC, 'shared', 'feedbackCrypto.js'));
require(join(SRC, 'shared', 'manutenzione.js'));
require(join(SRC, 'shared', 'feedback.js'));
const disco = new Map();
globalThis.SN_STORAGE = {
  getRaw: async (k, d) => (disco.has(k) ? JSON.parse(disco.get(k)) : d),
  setRaw: async (k, v) => { disco.set(k, JSON.stringify(v)); },
};
require(join(SRC, 'main', 'services', 'feedbackOutbox.js'));
const M = globalThis.SN_MANUTENZIONE;
const FB = globalThis.SN_FEEDBACK;
const Coda = globalThis.SN_FEEDBACK_OUTBOX;

const SENZA_DB = JSON.stringify({ error: { code: 404, status: 'NOT_FOUND', message: 'The database (default) does not exist for project filo-8b9cb Please visit …' } });
const j = (status, corpo) => ({ ok: status < 400, status, json: async () => corpo, text: async () => (typeof corpo === 'string' ? corpo : JSON.stringify(corpo)) });

// Il server finto come quello vero: acceso, ogni scrittura diretta (quella dell'owner) è 403 e la funzione degli altri
// 503 con la frase; senza database, tutto è 404.
let modo;
let viste;
let ingresso;
const fetchVera = globalThis.fetch;
beforeEach(() => {
  modo = 'aperto';
  viste = { stato: 0, create: [], upload: 0 };
  ingresso = ingressoFinto({
    risposta: (data) => {
      if (modo === 'manutenzione' || modo === 'senza-db') throw new Error(`callable feedbackSubmit 503: ${M.FRASE}`);
      return { ok: true, stato: 'in_coda', id: data.id, num: 2901 };
    },
  });
  disco.clear();
  Coda._reset();
  Coda._setAuto(false);
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('config/manutenzione')) {
      viste.stato += 1;
      if (modo === 'rete') throw new TypeError('fetch failed');
      if (modo === 'senza-db') return j(404, SENZA_DB);
      if (modo === 'mai-acceso' || modo === 'permesso') return j(404, { error: { status: 'NOT_FOUND', message: 'Document "projects/x/databases/(default)/documents/config/manutenzione" not found.' } });
      return j(200, { fields: { attivo: { booleanValue: modo === 'manutenzione' }, dal: { timestampValue: '2026-12-24T12:00:00Z' } } });
    }
    if (u.includes('firebasestorage')) { viste.upload += 1; return j(200, { name: 'feedback/x', downloadTokens: 'tok' }); }
    if (modo === 'senza-db') return j(404, SENZA_DB);
    if (u.includes('/counters/')) {
      if (opts.method === 'PATCH') { if (modo === 'manutenzione') return j(403, 'PERMISSION_DENIED'); viste.numeri += 1; return j(200, {}); }
      return j(200, { fields: { value: { integerValue: '2900' } }, updateTime: '2026-12-24T00:00:00Z' });
    }
    if (u.includes(':commit')) {
      viste.create.push(JSON.parse(opts.body).writes[0].update.fields);
      return modo === 'manutenzione' || modo === 'permesso' ? j(403, 'PERMISSION_DENIED') : j(200, { writeResults: [{}] });
    }
    throw new Error(`indirizzo non previsto: ${u}`);
  };
});
afterEach(() => { globalThis.fetch = fetchVera; });

test('attiva: acceso, spento, mai creato, database che non esiste, rete che manca', async () => {
  for (const [m, atteso] of [['manutenzione', true], ['aperto', false], ['mai-acceso', false], ['senza-db', true], ['rete', false]]) {
    modo = m;
    assert.equal(await M.attiva(), atteso, m);
  }
});

test('lo stato si chiede all’indirizzo che usano già le altre letture, quello di prova compreso', async () => {
  const chiesti = [];
  const finta = globalThis.fetch;
  globalThis.fetch = async (u, o) => { chiesti.push(String(u)); return finta(u, o); };
  await M.attiva();
  M.usa({ base: 'http://127.0.0.1:9/documenti', chiave: 'k' });
  await M.attiva();
  M.usa(null);
  assert.deepEqual(chiesti, [
    `${FB.rest.FIRESTORE_BASE}/config/manutenzione?key=${FB.rest.API_KEY}`,
    'http://127.0.0.1:9/documenti/config/manutenzione?key=k',
  ]);
});

test('eManutenzione riconosce il rifiuto delle funzioni dal motivo o dalla frase', () => {
  assert.equal(M.eManutenzione(M.errore()), true);
  assert.equal(M.eManutenzione(Object.assign(new Error('callable x 503'), { reason: 'manutenzione' })), true);
  assert.equal(M.eManutenzione(new Error(`callable walletRedeem 503: ${M.FRASE}`)), true);
  assert.equal(M.eManutenzione(new Error('callable walletRedeem 503: giù')), false);
  assert.equal(M.eManutenzione(null), false);
});

test('un feedback in manutenzione si ferma al primo rifiuto, senza provare i ripieghi che gli tolgono firma e numero', async () => {
  for (const m of ['manutenzione', 'senza-db']) {
    modo = m;
    await assert.rejects(FB.submit({ text: 'ciao', name: 'Titolo' }), (e) => M.eManutenzione(e), m);
    await assert.rejects(FB.submit({ text: 'ciao', clientId: 'owner:x' }, { idToken: 't', soloAdmin: true }), (e) => M.eManutenzione(e) && !e.accessoOwner, `${m}, owner`);
  }
  assert.ok(viste.create.every((f) => f.name !== undefined && f.updatedAt === undefined && f.clientIdHash), 'nessuna create senza titolo');
  assert.ok(viste.create.length <= 2, `una scrittura provata per invio, non cinque: ${viste.create.length}`);
});

test('con degli allegati la manutenzione si chiede prima di caricarli', async () => {
  modo = 'manutenzione';
  const images = [{ dataUrl: 'data:image/png;base64,iVBORw0KGgo=' }];
  await assert.rejects(FB.submit({ text: 'ciao', images }), (e) => M.eManutenzione(e));
  assert.equal(viste.upload, 0);
  assert.equal(viste.create.length, 0);
});

test('senza allegati un invio normale non costa una lettura in più, e un 403 vero passa ancora dai ripieghi', async () => {
  const r = await FB.submit({ text: 'ciao', name: 'Titolo' });
  assert.equal(r.seq, 2901);
  assert.equal(viste.stato, 0);
  modo = 'permesso';
  await assert.rejects(FB.submit({ text: 'ciao', name: 'Titolo' }), /\(403\)/);
  assert.equal(viste.stato, 1, 'lo stato si chiede una volta sola per invio');
  assert.ok(viste.create.length > 3, 'i ripieghi per le regole vecchie ci sono ancora');
});

test('la coda del riquadro tiene la voce finché dura e la manda intera quando finisce', async () => {
  modo = 'manutenzione';
  const id = 'abc-123-4567-89ab-cdef';
  await Coda.enqueue({ text: 'il testo che non si deve perdere', submissionId: id, name: 'Titolo' });
  for (let i = 0; i < 3; i++) assert.equal(await Coda.flush(), false);
  assert.equal(Coda.size(), 1);
  assert.equal(JSON.parse(disco.get('feedbackOutbox'))[0].payload.text, 'il testo che non si deve perdere', 'sta anche su disco');
  modo = 'aperto';
  viste.create.length = 0;
  assert.equal(await Coda.flush(), true);
  assert.equal(viste.create.length, 1);
  assert.equal(viste.create[0].name.stringValue, 'Titolo');
  assert.equal(viste.create[0].seq.integerValue, '2901');
});

test('la voce dell’owner in manutenzione resta sua: non aspetta un accesso che ha già', async () => {
  modo = 'manutenzione';
  let avvisi = 0;
  Coda.init({ tokenOwner: async () => 'tok', onAttesaOwner: () => { avvisi += 1; } });
  Coda._setAuto(false);
  await Coda.enqueue({ text: 'x', clientId: 'owner:a', submissionId: 'abc-123-4567-89ab-cde1', name: 'T' }, { dallOwner: true });
  await Coda.flush();
  assert.equal(avvisi, 0);
  assert.equal(Coda._peek()[0].attesaAccesso, false);
  modo = 'aperto';
  assert.equal(await Coda.flush(), true);
  assert.equal(viste.create.at(-1).senderProof.stringValue, 'admin');
});
