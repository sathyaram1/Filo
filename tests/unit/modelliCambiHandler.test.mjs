// La porta del main verso il registro dei cambi dei modelli predefiniti (handlers/auth.js, #3180): chiede `modelli.*` a
// ownerManutentore e porta alla pagina solo le funzioni, in forma chiusa; un campo storto non parte. Harness di
// filaQuantoHandler.test.mjs: handler vero, server HTTP locale.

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

function chiama(type, extra = {}) {
  const h = handlers.get(type);
  assert.ok(h, `il main non registra ${type}`);
  ricevute = [];
  return h(Object.assign({ type }, extra), { isShell: true }, 'filo://manage/manage.html');
}

test('il registro arriva alla pagina: le funzioni e le voci riscritte, coi valori e il motivo', async () => {
  const righe = [
    { id: 'r2', campo: 'models.filo_chat', tipo: 'cambio', chi: 'manutentore', atMs: 5, prima: 'a', dopo: 'b', motivo: 'Meglio.', misura: { casi: 3 } },
    { id: 'r1', campo: 'modelRegistry.nuovo', tipo: 'cambio', chi: 'manutentore', atMs: 4, prima: null, dopo: { model: 'x/y' }, motivo: '' },
    { id: 'r0', campo: 'profiloLeggero.filo_chat', tipo: 'annullo', chi: 'owner', atMs: 3, prima: { model: 'x/y' }, dopo: null, motivo: 'Torna a prima, da Gestione.' },
    { id: 'rv', campo: 'modelRegistry.opus', tipo: 'cambio', chi: 'manutentore', atMs: 2, prima: { model: 'x/y-1' }, dopo: { model: 'x/y-2' }, motivo: 'È uscita la versione dopo.' },
  ];
  rispondi = () => ({ status: 200, body: { result: { ok: true, righe } } });
  const r = await chiama(MSG.MODELLI_CAMBI_GET);
  assert.deepEqual(ricevute.map((x) => [x.path, x.data]), [['/ownerManutentore', { op: 'modelli.registro', limite: 500 }]]);
  assert.equal(r.ok, true);
  assert.deepEqual(r.righe.map((x) => x.campo), ['models.filo_chat', 'profiloLeggero.filo_chat', 'modelRegistry.opus'], 'una voce riscritta sì, una solo aggiunta no');
  assert.equal(r.righe[0].motivo, 'Meglio.');
  assert.deepEqual(r.righe[1].prima, { model: 'x/y' });
});

test('«Torna a prima» chiede l’annullo di quel campo; un campo storto non parte; il rifiuto del server arriva', async () => {
  rispondi = () => ({ status: 200, body: { result: { ok: true, campo: 'models.filo_chat', prima: 'b', dopo: 'a' } } });
  assert.deepEqual(await chiama(MSG.MODELLI_CAMBI_ANNULLA, { campo: 'models.filo_chat' }), { ok: true, campo: 'models.filo_chat', prima: 'b', dopo: 'a' });
  assert.deepEqual(ricevute[0].data, { op: 'modelli.annulla', campo: 'models.filo_chat' });
  for (const campo of ['excludedProviders', 'excludedProviders.x', '', 'models.']) {
    assert.equal((await chiama(MSG.MODELLI_CAMBI_ANNULLA, { campo })).ok, false, campo);
    assert.equal(ricevute.length, 0, campo);
  }
  rispondi = () => ({ status: 200, body: { result: { ok: false, detail: 'models.filo_chat non ha cambi nel registro' } } });
  assert.deepEqual(await chiama(MSG.MODELLI_CAMBI_ANNULLA, { campo: 'models.filo_chat' }), { ok: false, error: 'models.filo_chat non ha cambi nel registro' });
});
