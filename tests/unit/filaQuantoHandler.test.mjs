// La porta del main verso la fila (handlers/auth.js, FILA_QUANTO_GET, #3114.1): chiede `quanto` e `stato` al server e
// porta alla pagina, nel campo `fila`, il perché di chi non parte, i giorni e gli incagliati. Harness di
// manutentoreRecap.test.mjs: handler vero, server HTTP locale.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

let server;
let rispondi = () => ({ status: 200, body: { result: { ok: true } } });
let ricevute = [];
let handlers;
let MSG;

before(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      let data = {};
      try { data = JSON.parse(raw).data || {}; } catch (_) {}
      ricevute.push({ path: req.url, data });
      const r = rispondi(data);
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
      isSignedIn: () => true, isAdmin: () => true, getIdToken: async () => 'token-di-prova',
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

function chiama() {
  const h = handlers.get(MSG.FILA_QUANTO_GET);
  assert.ok(h, 'il main non registra FILA_QUANTO_GET');
  ricevute = [];
  return h({ type: MSG.FILA_QUANTO_GET }, { isShell: true }, 'filo://manage/manage.html');
}

const QUANTO = { ok: true, accesa: true, voci: { a1: { numero: '701', posto: 2, davanti: 1, giorni: 1 } } };
// La forma di `stato` del manutentore (scripts/lib/fila-stato.mjs la stampa): la fila sta in `fila`, i lavori in elenco.
const STATO = {
  ok: true, parallelismo: 4,
  fila: {
    accesa: true, tetto: 200, inFila: 1, emergenze: 0, posti: 0,
    lavori: [
      { numero: '700', priorita: 2, davanti: 0, giorni: 0, partito: true },
      { numero: '701', priorita: 2, davanti: 1, giorni: 1, perche: 'file occupati da #700' },
    ],
    incagliati: [{ numero: '700', ore: 1, dietro: ['701'] }],
  },
};

test('la pagina riceve posti e stato: il perché di chi non parte per numero, i giorni dell’ultimo, gli incagliati', async () => {
  rispondi = (d) => ({ status: 200, body: { result: d.op === 'quanto' ? QUANTO : STATO } });
  const r = await chiama();
  assert.deepEqual(ricevute.map((x) => [x.path, x.data.op]).sort(), [['/ownerManutentore', 'quanto'], ['/ownerManutentore', 'stato']]);
  assert.equal(r.ok, true);
  assert.equal(r.accesa, true);
  assert.deepEqual(r.voci.a1, { numero: '701', posto: 2, davanti: 1, giorni: 1 });
  assert.equal(r.fila.lavori['701'].perche, 'file occupati da #700');
  assert.equal(r.fila.lavori['700'].partito, true);
  assert.equal(r.fila.giorni, 1);
  assert.equal(r.fila.inFila, 1);
  assert.deepEqual(r.fila.incagliati, [{ numero: '700', ore: 1, dietro: ['701'] }]);
});

test('il posto nella fila delle fusioni arriva alla pagina anche con la fila dei lavori spenta (#3746)', async () => {
  const fusioni = { quanti: 37, posti: { a1: 4 } };
  rispondi = (d) => ({ status: 200, body: { result: d.op === 'quanto' ? { ok: true, accesa: false, fusioni } : STATO } });
  const r = await chiama();
  assert.equal(r.accesa, false);
  assert.deepEqual(r.fusioni, fusioni);
});

test('senza lo stato i posti restano e il perché è ignoto; senza i posti si dice perché', async () => {
  rispondi = (d) => (d.op === 'quanto' ? { status: 200, body: { result: QUANTO } } : { status: 500, body: {} });
  const r = await chiama();
  assert.equal(r.ok, true);
  assert.equal(r.fila, null);
  assert.equal(r.voci.a1.posto, 2);
  rispondi = (d) => (d.op === 'quanto' ? { status: 200, body: { result: { ok: false, detail: 'fila illeggibile' } } } : { status: 200, body: { result: STATO } });
  assert.deepEqual(await chiama(), { ok: false, error: 'fila illeggibile' });
});
