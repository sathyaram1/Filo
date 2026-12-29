// La porta del main verso la spesa del server coi modelli, per slot (handlers/auth.js, #3431): chiede `costi.modelli` a
// ownerManutentore e porta alla pagina solo numeri e nomi. Harness di modelliCambiHandler.test.mjs.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

let server;
let rispondi;
let ricevute = [];
let admin = true;
let handlers;
let MSG;

before(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      ricevute.push([req.url, JSON.parse(raw).data]);
      const r = rispondi();
      res.writeHead(r.status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(r.body));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.FILO_FUNCTIONS_BASE = `http://127.0.0.1:${server.address().port}`;
  const authPath = require.resolve(join(ROOT, 'src', 'main', 'auth', 'google-auth.js'));
  require.cache[authPath] = {
    id: authPath, filename: authPath, loaded: true,
    exports: {
      isSignedIn: () => true, isAdmin: () => admin, getIdToken: async () => 'token-di-prova',
      getProfile: () => ({ email: 'owner@esempio' }), getUid: async () => 'uid-owner', getAccessToken: async () => '',
      onChange: () => () => {},
    },
  };
  for (const m of ['constants.js', 'messages.js', 'feedbackTransitions.js', 'filaQuanto.js']) require(join(ROOT, 'src', 'shared', m));
  MSG = globalThis.SN_MSG.MSG;
  const register = require(join(ROOT, 'src', 'main', 'services', 'handlers', 'auth.js'));
  handlers = new Map();
  register((type, fn) => handlers.set(type, fn), { MSG, broadcastToTabs() {}, broadcastLiveUpdate() {}, broadcastToFiloPages() {} });
});

after(async () => {
  delete process.env.FILO_FUNCTIONS_BASE;
  await new Promise((r) => server.close(r));
});

const chiama = () => { ricevute = []; return handlers.get(MSG.COSTI_MODELLI_GET)({ type: MSG.COSTI_MODELLI_GET }, { isShell: true }, 'filo://manage/manage.html'); };
const conRighe = (righe) => () => ({ status: 200, body: { result: { ok: true, righe } } });

test('la spesa per slot arriva alla pagina; un costo non detto resta sconosciuto, mai zero', async () => {
  rispondi = conRighe([
    { slot: 'judge1', nome: 'giudice 1', ieri: { chiamate: 4, spesa: 0.12, senzaCosto: 0, tokenIn: 9 }, settimana: { chiamate: 9, spesa: 0.8, chiave: 0.8, senzaCosto: 1 }, prima: { chiamate: 0, spesa: 0 }, modelli: ['acme/aperto-1', 7] },
    { slot: 'judgeDesign', nome: 'giudice di design', ieri: { chiamate: 2, spesa: null, senzaCosto: 2 } },
    { slot: '<b>x</b>', nome: 'storto' },
  ]);
  const r = await chiama();
  assert.deepEqual(ricevute, [['/ownerManutentore', { op: 'costi.modelli' }]]);
  assert.equal(r.ok, true);
  assert.deepEqual(r.righe.map((x) => x.slot), ['judge1', 'judgeDesign']);
  assert.deepEqual(r.righe[0], {
    slot: 'judge1', nome: 'giudice 1', ieri: { chiamate: 4, spesa: 0.12, chiave: null, senzaCosto: 0 }, settimana: { chiamate: 9, spesa: 0.8, chiave: 0.8, senzaCosto: 1 },
    prima: { chiamate: 0, spesa: 0, chiave: null, senzaCosto: 0 }, modelli: ['acme/aperto-1'],
  });
  assert.equal(r.conto, null, 'un server che non dà il conto della settimana');
  rispondi = () => ({ status: 200, body: { result: { ok: true, righe: [], conto: { budgetUsd: 20, settimana: { spesa: 6.4, minimo: true, giudicati: 100, medio: 0.064, aMonte: '<b>' }, proiezione: 14.9 } } } });
  assert.deepEqual((await chiama()).conto, {
    settimana: { spesa: 6.4, minimo: true, giudicati: 100, medio: 0.064, aMonte: null },
    prima: { spesa: null, minimo: false, giudicati: null, medio: null, aMonte: null }, proiezione: 14.9,
  });
  assert.equal(r.righe[1].ieri.spesa, null);
  assert.equal(r.righe[1].settimana.spesa, null, 'un periodo che il server non manda non è una spesa di zero');
});

// ownerManutentore non restituisce un esito negativo: lo lancia, e arriva un errore del protocollo delle callable.
const errore = (http, status, message, reason) => () => ({ status: http, body: { error: { status, message, ...(reason ? { details: { reason } } : {}) } } });

test('un server che non la conta, uno che fallisce e chi non è l’owner: una frase sulla spesa, mai il testo del guasto', async () => {
  rispondi = errore(400, 'INVALID_ARGUMENT', 'op: taccuino, taccuino.scrivi, recap, stato', 'malformed');
  assert.deepEqual(await chiama(), { ok: false, error: 'Il server non conta ancora la spesa dei modelli.' });
  rispondi = errore(400, 'INVALID_ARGUMENT', '14 UNAVAILABLE: connect ECONNREFUSED', 'costi_non_letti');
  assert.deepEqual(await chiama(), { ok: false, error: 'Il server non ha dato la spesa dei modelli.' });
  rispondi = errore(500, 'INTERNAL', 'INTERNAL');
  assert.deepEqual(await chiama(), { ok: false, error: 'Il server non ha dato la spesa dei modelli.' });
  rispondi = () => ({ status: 404, body: {} });
  assert.match((await chiama()).error, /la spesa dei modelli/);
  rispondi = errore(403, 'PERMISSION_DENIED', 'not owner');
  assert.match((await chiama()).error, /quello del proprietario/);
  admin = false;
  const r = await chiama();
  admin = true;
  assert.equal(r.code, 'not_admin');
  assert.deepEqual(ricevute, [], 'chi non è l’owner non arriva al server');
});
