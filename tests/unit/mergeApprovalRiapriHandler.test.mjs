// «Chiedi di nuovo il via libera» (scheda Fusione di Gestione, #1040) passa dal main prima del server: qui il
// gestore vero, con un server onCall finto, traduce per la pagina pratica mancante, server muto, rifiuto, esito e
// numero della richiesta (#1040.5). Harness di mergeApprovalApproveHandler.test.mjs.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');

// Gli esiti di runRiapri sul server (filo-security, functions/src/routine/riapriRichiesta.js, ESITO).
const ESITI_DEL_SERVER = ['aperta', 'conflitto', 'senza_ramo', 'usata', 'non_ferma', 'lavoro_server', 'mosso', 'senza_controllo'];

let server;
let handlers;
let MSG;
let chiamate = [];
// Cosa fa il server alla prossima riapertura: { result } come onCall, { status, error } come HttpsError, o 'muto'.
let risposta = null;

before(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      let data = {};
      try { data = JSON.parse(raw).data || {}; } catch (_) {}
      if (data.op !== 'riapri') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ result: { ok: true, pending: [], failed: [], recent: [] } }));
      }
      chiamate.push({ path: req.url, auth: req.headers.authorization, data });
      if (risposta === 'muto') return req.socket.destroy();
      if (risposta && risposta.status) {
        res.writeHead(risposta.status, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: risposta.error }));
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ result: risposta }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.FILO_FUNCTIONS_BASE = `http://127.0.0.1:${server.address().port}`;

  const authPath = require.resolve(join(ROOT, 'src', 'main', 'auth', 'google-auth.js'));
  require.cache[authPath] = {
    id: authPath, filename: authPath, loaded: true,
    exports: {
      isSignedIn: () => true,
      isAdmin: () => true,
      getIdToken: async () => 'token-di-prova',
      getProfile: () => ({ email: 'owner@esempio' }),
      getUid: async () => 'uid-owner',
      getAccessToken: async () => '',
      onChange: () => () => {},
    },
  };

  require(join(ROOT, 'src', 'shared', 'constants.js'));
  require(join(ROOT, 'src', 'shared', 'messages.js'));
  MSG = globalThis.SN_MSG.MSG;

  const register = require(join(ROOT, 'src', 'main', 'services', 'handlers', 'auth.js'));
  handlers = new Map();
  register((type, fn) => handlers.set(type, fn), {
    MSG, broadcastToTabs() {}, broadcastToFiloPages() {}, broadcastLiveUpdate() {},
  });
});

after(async () => {
  delete process.env.FILO_FUNCTIONS_BASE;
  await new Promise((r) => server.close(r));
});

function riapri(feedbackId = 'fb-1040-fermo') {
  const h = handlers.get(MSG.MERGE_APPROVAL_RIAPRI);
  assert.ok(h, 'il main non registra il gestore della riapertura');
  chiamate = [];
  return h({ type: MSG.MERGE_APPROVAL_RIAPRI, feedbackId }, { isShell: true }, 'filo://manage/manage.html');
}

test('riaperta: alla pagina arrivano l’esito col suo nome e il numero della richiesta', async () => {
  risposta = { ok: true, esito: 'aperta', requestId: 'c0ffeec0ffeec0ffeec0ffee' };
  const r = await riapri('  fb-1040-fermo  ');
  assert.deepEqual(r, { ok: true, esito: 'aperta', requestId: 'c0ffeec0ffeec0ffeec0ffee' });
  // Al server va la pratica giusta, con l'operazione giusta e il token dell'owner.
  assert.equal(chiamate.length, 1);
  assert.equal(chiamate[0].path, '/ownerMergeApprovals');
  assert.deepEqual(chiamate[0].data, { op: 'riapri', feedbackId: 'fb-1040-fermo' });
  assert.equal(chiamate[0].auth, 'Bearer token-di-prova');
});

test('#3536 col limite di GitHub la pagina riceve la frase con l’ora di qui, non quella tecnica del server', async () => {
  require(join(ROOT, 'src', 'shared', 'mergeApprovals.js'));
  const riparte = new Date(2026, 11, 22, 17, 20);
  risposta = { ok: false, reason: 'github_limite', detail: `ripartono alle ${riparte.toISOString()}`, riparteAlle: riparte.toISOString() };
  assert.deepEqual(await riapri(), { ok: false, error: 'GitHub ha finito le richieste concesse al server: riprova dopo le 17:20.' });
  risposta = { ...risposta, limiteTipo: 'secondario' };
  assert.deepEqual(await riapri(), { ok: false, error: 'GitHub ha chiesto al server una pausa per troppe richieste ravvicinate: riprova dopo le 17:20.' }, 'la causa vera (#3850)');
});

test('ogni esito del server arriva alla pagina col nome che lei conosce', async () => {
  const pagina = readFileSync(join(ROOT, 'src', 'pages', 'manage', 'manageLivelli.js'), 'utf8');
  const blocco = (pagina.match(/const RIAPRI_ESITI = \{([\s\S]*?)\n {4}\};/) || [])[1] || '';
  assert.ok(blocco, 'la pagina non ha più le frasi degli esiti della riapertura');
  for (const esito of ESITI_DEL_SERVER) {
    risposta = { ok: true, esito };
    const r = await riapri();
    assert.deepEqual(r, { ok: true, esito }, `l’esito «${esito}» non arriva com’è`);
    assert.match(blocco, new RegExp(`\\n\\s+${esito}: \\{`), `la pagina non ha una frase per l’esito «${esito}»`);
  }
});

test('pratica mancante: il main non chiama il server e lo dice', async () => {
  risposta = { ok: true, esito: 'aperta', requestId: 'x' };
  for (const id of ['', '   ']) {
    const r = await riapri(id);
    assert.deepEqual(r, { ok: false, error: 'Manca la pratica di cui chiedere la fusione.' });
    assert.equal(chiamate.length, 0);
  }
});

test('pratica che il server non trova: arriva la sua frase, non un successo', async () => {
  // runRiapri la rifiuta (feedback_assente) e la funzione la manda come HttpsError failed-precondition.
  risposta = { status: 400, error: { status: 'FAILED_PRECONDITION', message: 'il server non trova questa pratica' } };
  const r = await riapri();
  assert.deepEqual(r, { ok: false, error: 'il server non trova questa pratica' });
});

test('guasto del server (ok:false): arriva il dettaglio, o il motivo se manca', async () => {
  risposta = { ok: false, reason: 'github_500', detail: 'punta del ramo non risolvibile: timeout' };
  assert.deepEqual(await riapri(), { ok: false, error: 'punta del ramo non risolvibile: timeout' });
  risposta = { ok: false, reason: 'richieste_illeggibili' };
  assert.deepEqual(await riapri(), { ok: false, error: 'richieste_illeggibili' });
});

test('server che non risponde: la frase dice di controllare la connessione', async () => {
  risposta = 'muto';
  const r = await riapri();
  assert.equal(r.ok, false);
  assert.equal(r.error, 'Il server non risponde: controlla la connessione e riprova.');
});

test('esito vuoto o sconosciuto passa com’è: il main non si inventa un successo', async () => {
  risposta = { ok: true };
  assert.deepEqual(await riapri(), { ok: true, esito: '' });
  risposta = { ok: true, esito: 'nuovo_esito' };
  assert.deepEqual(await riapri(), { ok: true, esito: 'nuovo_esito' });
});
