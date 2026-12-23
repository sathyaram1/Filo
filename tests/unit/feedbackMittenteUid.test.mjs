// #1075 — il feedback dall'app porta l'uid dell'installazione (authUid) con lo stesso token nella richiesta: il server
// conta il tetto per mittente su quello, che chi scrive non sceglie. Le regole vecchie o un token rifiutato non
// fermano il feedback: riparte com'era, senza uid. Le regole: firestoreRulesSenderProof.test.mjs.

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const percorsoElectron = require.resolve('electron');
require.cache[percorsoElectron] = {
  id: percorsoElectron, filename: percorsoElectron, loaded: true,
  exports: { safeStorage: { isEncryptionAvailable: () => false }, app: { getPath: () => '/nessuna-cartella' } },
};
require('../../src/shared/feedbackPublicKey.js');
require('../../src/shared/feedbackCrypto.js');
require('../../src/shared/feedback.js');
const FB = globalThis.SN_FEEDBACK;

const fetchVero = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchVero;
  delete globalThis.SN_FEEDBACK_IDENTITA;
});

// Firestore finto: `rifiuta(campi, headers)` → stato da rispondere alla create, o 200.
function firestoreFinto(rifiuta = () => 0) {
  const scritture = [];
  globalThis.fetch = async (url, opts) => {
    const u = String(url);
    if (u.includes('/counters/')) {
      if (opts && opts.method === 'PATCH') return { ok: true, status: 200, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ fields: { value: { integerValue: '5' } }, updateTime: '2026-12-01T00:00:00Z' }) };
    }
    if (!u.includes(':commit')) throw new Error(`fetch inatteso: ${u}`);
    const campi = JSON.parse(opts.body).writes[0].update.fields;
    const headers = opts.headers || {};
    scritture.push({ campi, headers });
    const stato = rifiuta(campi, headers);
    if (stato) return { ok: false, status: stato, text: async () => 'PERMISSION_DENIED' };
    return { ok: true, status: 200, json: async () => ({ writeResults: [{}] }) };
  };
  return scritture;
}

test('con l’identità dell’installazione il feedback porta authUid e lo stesso token', async () => {
  globalThis.SN_FEEDBACK_IDENTITA = { ottieni: async () => ({ idToken: 'tok-anonimo', uid: 'uid-123' }) };
  const scritture = firestoreFinto();
  const r = await FB.submit({ text: 'il tasto non va', clientId: 'cli-1', submissionId: 'uid-prova-aaaa-0001' });
  assert.ok(r.id);
  assert.equal(scritture.length, 1);
  assert.deepEqual(scritture[0].campi.authUid, { stringValue: 'uid-123' });
  assert.equal(scritture[0].headers.Authorization, 'Bearer tok-anonimo');
});

test('regole vecchie che rifiutano authUid: il feedback riparte senza uid e senza token, e arriva', async () => {
  globalThis.SN_FEEDBACK_IDENTITA = { ottieni: async () => ({ idToken: 'tok-anonimo', uid: 'uid-123' }) };
  const scritture = firestoreFinto((campi) => ('authUid' in campi ? 403 : 0));
  const r = await FB.submit({ text: 'il tasto non va', clientId: 'cli-1', submissionId: 'uid-prova-aaaa-0002' });
  assert.ok(r.id);
  assert.equal(scritture.length, 2);
  const ultima = scritture.at(-1);
  assert.equal('authUid' in ultima.campi, false);
  assert.equal(ultima.headers.Authorization, undefined);
  assert.ok(ultima.campi.text, 'il resto del feedback resta');
});

test('token scaduto (401): il feedback riparte senza uid', async () => {
  globalThis.SN_FEEDBACK_IDENTITA = { ottieni: async () => ({ idToken: 'tok-scaduto', uid: 'uid-123' }) };
  const scritture = firestoreFinto((_, h) => (h.Authorization ? 401 : 0));
  await FB.submit({ text: 'ciao', clientId: 'cli-1', submissionId: 'uid-prova-aaaa-0003' });
  assert.equal(scritture.length, 2);
  assert.equal('authUid' in scritture[1].campi, false);
});

test('identità che non arriva (rete, persa, risposta storta): il feedback parte com’era, senza uid', async () => {
  for (const ottieni of [
    async () => { throw new Error('identità persa'); },
    async () => null,
    async () => ({ idToken: 'tok' }),
    async () => ({ idToken: 'tok', uid: 'x'.repeat(129) }),
  ]) {
    globalThis.SN_FEEDBACK_IDENTITA = { ottieni };
    const scritture = firestoreFinto();
    await FB.submit({ text: 'ciao', clientId: 'cli-1', submissionId: `uid-prova-aaaa-01${scritture.length}${String(ottieni).length}` });
    assert.equal(scritture.length, 1);
    assert.equal('authUid' in scritture[0].campi, false);
    assert.equal(scritture[0].headers.Authorization, undefined);
  }
});

test('identità che non risponde: dopo quindici secondi il feedback parte senza uid, non prima e non mai', async (t) => {
  // L'orologio finto parte quando l'invio chiede l'identità: il tetto d'attesa è il timer che nasce subito dopo.
  let chiesta = false;
  globalThis.SN_FEEDBACK_IDENTITA = {
    ottieni: () => { t.mock.timers.enable({ apis: ['setTimeout'] }); chiesta = true; return new Promise(() => {}); },
  };
  const scritture = firestoreFinto();
  const invio = FB.submit({ text: 'rete lenta', clientId: 'cli-1', submissionId: 'uid-prova-aaaa-0006' });
  const lascia = async () => { for (let i = 0; i < 50; i++) await new Promise((ok) => setImmediate(ok)); };
  for (let i = 0; i < 100 && !chiesta; i++) await lascia();
  assert.ok(chiesta, 'l’invio è arrivato a chiedere l’identità');
  t.mock.timers.tick(14_999);
  await lascia();
  assert.equal(scritture.length, 0, 'prima dei quindici secondi aspetta ancora l’identità');
  t.mock.timers.tick(1);
  const r = await invio;
  assert.ok(r.id);
  assert.equal(scritture.length, 1);
  assert.equal('authUid' in scritture[0].campi, false);
  assert.equal(scritture[0].headers.Authorization, undefined);
});

test('il cammino dell’owner col token admin non porta authUid', async () => {
  let chiesta = false;
  globalThis.SN_FEEDBACK_IDENTITA = { ottieni: async () => { chiesta = true; return { idToken: 'tok', uid: 'u' }; } };
  const scritture = firestoreFinto();
  await FB.submit({ text: 'ciao', clientId: 'owner:x', submissionId: 'uid-prova-aaaa-0005' }, { idToken: 'tok-admin' });
  assert.equal(scritture.length, 1);
  assert.equal('authUid' in scritture[0].campi, false);
  assert.equal(chiesta, false, 'col token admin l’identità anonima non serve');
});

test('anon-auth: perFeedback dà l’uid scritto nel token che manda', async () => {
  const anon = require('../../src/main/auth/anon-auth.js');
  anon._reset();
  const corpo = Buffer.from(JSON.stringify({ user_id: 'uid-dal-token', sub: 'uid-dal-token' })).toString('base64url');
  const jwt = `x.${corpo}.y`;
  globalThis.fetch = async (url) => {
    if (String(url).includes('accounts:signUp')) {
      return { ok: true, status: 200, json: async () => ({ idToken: jwt, refreshToken: 'r', expiresIn: '3600', localId: 'uid-dal-token' }) };
    }
    throw new Error(`fetch inatteso: ${url}`);
  };
  assert.deepEqual(await anon.perFeedback(), { idToken: jwt, uid: 'uid-dal-token' });
  anon._reset();
});
