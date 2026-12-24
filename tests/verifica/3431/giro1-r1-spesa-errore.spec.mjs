// Verifica #3431 giro 1: la spesa per slot quando il server risponde come risponde davvero. ownerManutentore non
// restituisce mai un esito negativo: lo lancia, e all'app arriva un 400 del protocollo delle callable col motivo dentro.
import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

let server;
let rifiuto;
let chiedi;

test.beforeAll(async () => {
  server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { status: 'INVALID_ARGUMENT', message: rifiuto.detail, details: { reason: rifiuto.reason } } }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.FILO_FUNCTIONS_BASE = `http://127.0.0.1:${server.address().port}`;
  const authPath = require.resolve(join(ROOT, 'src', 'main', 'auth', 'google-auth.js'));
  require.cache[authPath] = {
    id: authPath, filename: authPath, loaded: true,
    exports: {
      isSignedIn: () => true, isAdmin: () => true, getIdToken: async () => 'token-di-prova', getProfile: () => ({ email: 'owner@esempio' }),
      getUid: async () => 'uid-owner', getAccessToken: async () => '', onChange: () => () => {},
    },
  };
  for (const m of ['constants.js', 'messages.js', 'feedbackTransitions.js', 'filaQuanto.js']) require(join(ROOT, 'src', 'shared', m));
  const { MSG } = globalThis.SN_MSG;
  const handlers = new Map();
  require(join(ROOT, 'src', 'main', 'services', 'handlers', 'auth.js'))((type, fn) => handlers.set(type, fn), { MSG, broadcastToTabs() {}, broadcastLiveUpdate() {}, broadcastToFiloPages() {} });
  chiedi = () => handlers.get(MSG.COSTI_MODELLI_GET)({ type: MSG.COSTI_MODELLI_GET }, { isShell: true }, 'filo://manage/manage.html');
});

test.afterAll(async () => {
  delete process.env.FILO_FUNCTIONS_BASE;
  await new Promise((r) => server.close(r));
});

test('r1 la lettura fallita sul server è una frase, non l’errore del database', async () => {
  rifiuto = { reason: 'costi_non_letti', detail: '14 UNAVAILABLE: No connection established. Last error: connect ECONNREFUSED' };
  const r = await chiedi();
  expect(r.ok).toBe(false);
  expect(r.error).not.toContain('UNAVAILABLE');
  expect(r.error).toMatch(/spesa/i);
});

test('r1 un server che non conosce ancora la richiesta lo dice, non elenca le sue operazioni', async () => {
  rifiuto = { reason: 'malformed', detail: 'op: taccuino, taccuino.scrivi, taccuino.messoDaParte, recap, stato' };
  const r = await chiedi();
  expect(r.ok).toBe(false);
  expect(r.error).not.toContain('taccuino');
  expect(r.error).toMatch(/non conta ancora/i);
});
