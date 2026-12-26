// #2824: la stima del conto Google arriva dal server a Gestione, la soglia dell'owner arriva in config/routines al
// centesimo, e `costi` la stampa al manutentore. Handler vero, server HTTP locale, Firestore finto.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { righeCosti } from '../../scripts/lib/manutentore-fermi-costi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const STIMA = {
  ok: true, giorno: '2026-12-23', euro: 2.51, piuCare: [{ nome: 'pacemakerFire', euro: 0.41 }, { nome: 'onFeedbackScritto', euro: 0.2 }],
  trenta: { euro: 45.3, giorni: 30 }, letture: 1250000, scritture: 30000, modificheFeedback: 300, soglia: 2.4, raccoltaMs: 1, errori: [],
};

let server;
let rispondi;
let ricevute = [];
let handlers;
let MSG;
let vero;
let campi = {};
let patch = [];

before(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      ricevute.push({ path: req.url, data: JSON.parse(raw).data });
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
      isSignedIn: () => true, isAdmin: () => true, getIdToken: async () => 'token-di-prova', getProfile: () => ({ email: 'owner@esempio' }),
      getUid: async () => 'uid-owner', getAccessToken: async () => '', onChange: () => () => {},
    },
  };
  require(join(ROOT, 'src', 'shared', 'constants.js'));
  require(join(ROOT, 'src', 'shared', 'messages.js'));
  MSG = globalThis.SN_MSG.MSG;
  const register = require(join(ROOT, 'src', 'main', 'services', 'handlers', 'auth.js'));
  handlers = new Map();
  register((type, fn) => handlers.set(type, fn), { MSG, broadcastToTabs() {}, broadcastToFiloPages() {}, broadcastLiveUpdate() {} });
  vero = global.fetch;
  global.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (!u.includes('config/routines')) return vero(url, opts);
    if ((opts.method || 'GET') === 'PATCH') {
      const mask = new URL(u).searchParams.getAll('updateMask.fieldPaths');
      const body = JSON.parse(opts.body).fields || {};
      patch.push(mask);
      for (const k of mask) { if (body[k]) campi[k] = body[k]; else delete campi[k]; }
    }
    return { ok: true, status: 200, async json() { return { fields: campi }; }, async text() { return ''; } };
  };
});

after(async () => {
  global.fetch = vero;
  delete process.env.FILO_FUNCTIONS_BASE;
  await new Promise((r) => server.close(r));
});

const chiama = (msg) => handlers.get(msg.type)(msg, { isShell: true }, 'filo://manage/manage.html');

test('Gestione riceve la stima com’è sul server, e un server vecchio lo dice in parole', async () => {
  ricevute = [];
  rispondi = () => ({ status: 200, body: { result: STIMA } });
  const r = await chiama({ type: MSG.COSTI_GOOGLE_GET });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.stima, STIMA);
  assert.deepEqual(ricevute.map((x) => [x.path, x.data]), [['/ownerManutentore', { op: 'stimaGoogle' }]]);

  rispondi = () => ({ status: 400, body: { error: { status: 'INVALID_ARGUMENT', message: 'op: taccuino, recap, stato', details: { reason: 'malformed' } } } });
  const v = await chiama({ type: MSG.COSTI_GOOGLE_GET });
  assert.equal(v.ok, false);
  assert.match(v.error, /non misura ancora il conto Google/);
});

test('la soglia si salva al centesimo e da sola, si rilegge, resta nell’intervallo, e tolta sparisce', async () => {
  campi = { cap3: { integerValue: '3' }, costiTettoGiorno: { integerValue: '25' } };
  patch = [];
  const salva = (v) => chiama({ type: MSG.AUTOMATION_CAPS_SET, googleSogliaGiorno: v });
  assert.equal((await salva(1.505)).googleSogliaGiorno, 1.51);
  assert.equal((await chiama({ type: MSG.AUTOMATION_CAPS_GET })).googleSogliaGiorno, 1.51);
  assert.equal((await salva(0)).googleSogliaGiorno, 0.01);
  assert.equal((await salva(1e9)).googleSogliaGiorno, 10000);
  const no = await salva('tanti');
  assert.equal(no.ok, false);
  assert.match(no.error, /numero di euro/);
  assert.equal((await salva(false)).googleSogliaGiorno, null);
  assert.deepEqual(patch, Array(4).fill(['googleSogliaGiorno']));
  assert.equal(campi.googleSogliaGiorno, undefined);
  assert.equal(campi.costiTettoGiorno.integerValue, '25');
  // Una soglia storta nel documento vale assente, come per il server.
  for (const v of [{ integerValue: '0' }, { doubleValue: -2 }, { stringValue: '3' }]) {
    campi = { googleSogliaGiorno: v };
    assert.equal((await chiama({ type: MSG.AUTOMATION_CAPS_GET })).googleSogliaGiorno, null, JSON.stringify(v));
  }
});

test('`costi` dà al manutentore la stima, le più care e la soglia; un numero che manca è un trattino col suo comando', () => {
  const r = righeCosti({ fonti: {}, stimaGoogle: STIMA }).join('\n');
  assert.match(r, /Stima del conto Google \(2026-12-23\): 2\.51 €; ultimi 30 giorni 45\.30 € \(30 misurati\); soglia dell'owner 2\.40 € al giorno\./);
  assert.match(r, /letture 1\.250\.000, scritture 30\.000, modifiche ai feedback 300/);
  assert.match(r, /le più care, prima delle quote gratuite: pacemakerFire 0\.41 €; onFeedbackScritto 0\.20 €/);
  const senza = righeCosti({ fonti: {}, stimaGoogle: { ok: true, giorno: '2026-12-23', euro: null, piuCare: [], trenta: { euro: null, giorni: 0 }, letture: null, soglia: null, errori: [{ cosa: 'consumi', motivo: 'permesso', comando: 'gcloud projects x' }] } }).join('\n');
  assert.match(senza, /\(2026-12-23\): –; ultimi 30 giorni – \(0 misurati\); soglia dell'owner nessuna/);
  assert.match(senza, /letture –, scritture –, modifiche ai feedback –/);
  assert.match(senza, /manca: il server non ha il permesso di leggere i consumi; un «da fare» per l'owner: gcloud projects x/);
  assert.match(righeCosti({ fonti: {} }).join('\n'), /Stima del conto Google: – \(il server non la dà ancora\)/);
});
