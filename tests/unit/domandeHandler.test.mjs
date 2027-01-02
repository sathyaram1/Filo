// Le porte della pagina verso ownerDomande (#1149) passano dal main (handlers/auth.js): la richiesta arriva al
// server con i soli campi ammessi, e una callable non ancora pubblicata si dice all'owner, non come «riprova».
// Harness di mergeApprovalApproveHandler.test.mjs: handler vero, sessione da proprietario finta, server HTTP locale.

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
      res.writeHead(r.status, { 'Content-Type': r.html ? 'text/html' : 'application/json' });
      res.end(r.html || JSON.stringify(r.body));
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
  require(join(ROOT, 'src', 'shared', 'constants.js'));
  require(join(ROOT, 'src', 'shared', 'messages.js'));
  MSG = globalThis.SN_MSG.MSG;
  const register = require(join(ROOT, 'src', 'main', 'services', 'handlers', 'auth.js'));
  handlers = new Map();
  register((type, fn) => handlers.set(type, fn), { MSG, broadcastToTabs() {}, broadcastToFiloPages() {}, broadcastLiveUpdate() {} });
});

after(async () => {
  delete process.env.FILO_FUNCTIONS_BASE;
  await new Promise((r) => server.close(r));
});

function chiama(msg) {
  const h = handlers.get(msg.type);
  assert.ok(h, `il main non registra ${msg.type}`);
  ricevute = [];
  return h(msg, { isShell: true }, 'filo://manage/manage.html');
}

test('elenco: al server va op elenco col delta, alla pagina domande, riferimenti e adesso', async () => {
  rispondi = () => ({ status: 200, body: { result: { ok: true, domande: [{ id: 'D-1' }], riferimenti: { f1: { num: '#8' } }, adesso: 1234 } } });
  const r = await chiama({ type: MSG.DOMANDE_ELENCO, dopo: 1000, extra: 'ignorato' });
  assert.deepEqual(r, { ok: true, domande: [{ id: 'D-1' }], riferimenti: { f1: { num: '#8' } }, adesso: 1234, altre: false });
  assert.equal(ricevute[0].path, '/ownerDomande');
  assert.deepEqual(ricevute[0].data, { op: 'elenco', dopo: 1000 });
});

test('rispondi: passano solo id, scelta intera e testo; senza nessuno dei due il server non si chiama', async () => {
  rispondi = () => ({ status: 200, body: { result: { ok: true, domanda: { id: 'D-3', stato: 'chiusa' }, esito: { ok: true } } } });
  const r = await chiama({ type: MSG.DOMANDA_RISPONDI, id: 'D-3', scelta: 1, testo: 'va bene', autore: 'owner', fiducia: 'fidato' });
  assert.equal(r.ok, true);
  assert.deepEqual(ricevute[0].data, { op: 'rispondi', id: 'D-3', scelta: 1, testo: 'va bene' }, 'chi ha scritto lo decide il server');
  const vuota = await chiama({ type: MSG.DOMANDA_RISPONDI, id: 'D-3', scelta: '1' });
  assert.equal(vuota.ok, false);
  assert.equal(ricevute.length, 0);
});

const Pendenti = require(join(ROOT, 'src', 'main', 'services', 'codeManutenzione.js')).risposte;
const CHIUSO = () => ({ status: 503, body: { error: { status: 'UNAVAILABLE', message: globalThis.SN_MANUTENZIONE.FRASE, details: { reason: 'manutenzione' } } } });
const inAttesa = async () => (await chiama({ type: MSG.DOMANDE_IN_ATTESA })).voci;

test('server in manutenzione (#2825): la risposta aspetta nel main e parte da sola; un rifiuto diverso no', async () => {
  rispondi = CHIUSO;
  assert.deepEqual(await chiama({ type: MSG.DOMANDA_RISPONDI, id: 'D-3', testo: 'va bene' }), { ok: true, inAttesa: true });
  await Pendenti.riprova();
  assert.deepEqual(await inAttesa(), [{ id: 'D-3', testo: 'va bene' }]);
  rispondi = () => ({ status: 200, body: { result: { ok: true } } });
  ricevute = [];
  await Pendenti.riprova();
  assert.deepEqual(ricevute[0].data, { op: 'rispondi', id: 'D-3', testo: 'va bene' });
  assert.deepEqual(await inAttesa(), []);

  rispondi = () => ({ status: 503, body: { error: { status: 'UNAVAILABLE', message: 'giù' } } });
  assert.deepEqual(await chiama({ type: MSG.DOMANDA_RISPONDI, id: 'D-3', testo: 'va bene' }), { ok: false, error: 'giù' });
  assert.deepEqual(await inAttesa(), []);
});

test('consiglio in manutenzione (#2825): aspetta e parte da solo, senza coprire una risposta già scritta', async () => {
  rispondi = CHIUSO;
  await chiama({ type: MSG.DOMANDA_RISPONDI, id: 'D-4', testo: 'le mie parole' });
  const c = await chiama({ type: MSG.DOMANDE_CONSIGLIO, ids: ['D-1', 'D-2', 'D-4'] });
  assert.equal(c.ok, true);
  assert.deepEqual(c.esiti.slice(0, 2), [{ id: 'D-1', ok: true, inAttesa: true }, { id: 'D-2', ok: true, inAttesa: true }]);
  assert.equal(c.esiti[2].ok, false);
  assert.match(c.esiti[2].dettaglio, /già una tua risposta scritta/);
  assert.deepEqual(await inAttesa(), [{ id: 'D-4', testo: 'le mie parole' },
    { id: 'D-1', testo: '', consiglio: true }, { id: 'D-2', testo: '', consiglio: true }]);

  // Il server risponde sempre 200 a un consiglio: il rifiuto di una domanda sta nel suo esito.
  rispondi = (d) => ({ status: 200, body: { result: d.op === 'consiglio'
    ? { ok: true, esiti: d.ids.map((id) => (id === 'D-2' ? { id, ok: false, errore: 'una_per_una', dettaglio: 'va letta' } : { id, ok: true })) }
    : { ok: true } } });
  ricevute = [];
  await Pendenti.riprova();
  assert.deepEqual(ricevute.map((r) => r.data), [{ op: 'rispondi', id: 'D-4', testo: 'le mie parole' },
    { op: 'consiglio', ids: ['D-1'] }, { op: 'consiglio', ids: ['D-2'] }]);
  const resta = await inAttesa();
  assert.equal(resta.length, 1);
  assert.equal(resta[0].id, 'D-2');
  assert.match(resta[0].errore, /va letta/);
  await chiama({ type: MSG.DOMANDE_IN_ATTESA, ripresa: 'D-2' });
  assert.deepEqual(await inAttesa(), []);
});

test('risposta in attesa (#2825): una scelta fatta dopo si porta le parole, e ritirata non parte più', async () => {
  rispondi = CHIUSO;
  await chiama({ type: MSG.DOMANDA_RISPONDI, id: 'D-6', testo: 'attento ai prezzi' });
  await chiama({ type: MSG.DOMANDA_RISPONDI, id: 'D-6', scelta: 1 });
  assert.deepEqual(await inAttesa(), [{ id: 'D-6', testo: 'attento ai prezzi', scelta: 1 }]);
  const r = await chiama({ type: MSG.DOMANDE_IN_ATTESA, ritira: 'D-6' });
  assert.deepEqual(r, { ok: true, voci: [], ritirata: true });
  assert.equal((await chiama({ type: MSG.DOMANDE_IN_ATTESA, ritira: 'D-6' })).ritirata, false, 'non c’è più: non si dice ritirata');
  rispondi = () => ({ status: 200, body: { result: { ok: true } } });
  ricevute = [];
  await Pendenti.riprova();
  assert.equal(ricevute.length, 0);
});

test('callable non ancora pubblicata: la pagina lo legge in chiaro', async () => {
  rispondi = () => ({ status: 404, html: '<html>Page not found</html>' });
  const r = await chiama({ type: MSG.DOMANDE_ELENCO });
  assert.equal(r.ok, false);
  assert.match(r.error, /non sono ancora pubblicate/);
});

test('un rifiuto del server arriva con la sua frase; consiglio porta gli esiti', async () => {
  rispondi = () => ({ status: 404, body: { error: { status: 'NOT_FOUND', message: 'La domanda D-9 non esiste.' } } });
  const r = await chiama({ type: MSG.DOMANDA_MOSTRA, id: 'D-9' });
  assert.deepEqual(r, { ok: false, error: 'La domanda D-9 non esiste.' });
  rispondi = () => ({ status: 200, body: { result: { ok: true, esiti: [{ id: 'D-1', ok: true, etichetta: 'Archivia #8' }, { id: 'D-2', ok: false, errore: 'una_per_una' }] } } });
  const c = await chiama({ type: MSG.DOMANDE_CONSIGLIO, ids: ['D-1', ' D-2 ', ''] });
  assert.equal(c.ok, true);
  assert.equal(c.esiti.length, 2);
  assert.deepEqual(ricevute[0].data, { op: 'consiglio', ids: ['D-1', 'D-2'] });
});

test('archivia e riapri: al server l’operazione e l’id, alla pagina la domanda', async () => {
  rispondi = (data) => ({ status: 200, body: { result: { ok: true, domanda: { id: data.id, stato: data.op === 'archivia' ? 'chiusa' : 'aperta' } } } });
  const a = await chiama({ type: MSG.DOMANDA_ARCHIVIA, id: 'D-5' });
  assert.deepEqual(a, { ok: true, domanda: { id: 'D-5', stato: 'chiusa' } });
  assert.deepEqual(ricevute[0].data, { op: 'archivia', id: 'D-5' });
  const r = await chiama({ type: MSG.DOMANDA_RIAPRI, id: 'D-5' });
  assert.equal(r.domanda.stato, 'aperta');
  assert.deepEqual(ricevute[0].data, { op: 'riapri', id: 'D-5' });
  assert.equal('resoconto' in r, false);
  // #2007: quello che la riapertura non ha potuto disfare arriva alla pagina.
  rispondi = (data) => ({ status: 200, body: { result: { ok: true, domanda: { id: data.id, stato: 'aperta' }, resoconto: ' #813 era già fuso: resta. ' } } });
  const disfatta = await chiama({ type: MSG.DOMANDA_RIAPRI, id: 'D-5' });
  assert.deepEqual(disfatta, { ok: true, domanda: { id: 'D-5', stato: 'aperta' }, resoconto: '#813 era già fuso: resta.' });
});

test('fiducia (#2078): al server op, id e fidata; senza id non si chiama; un server vecchio si dice col nome', async () => {
  rispondi = (data) => ({ status: 200, body: { result: { ok: true, fiducia: data.fidata ? 'fidato' : 'non_fidato', domanda: { id: data.id, fiducia: data.fidata ? 'fidato' : 'non_fidato' } } } });
  const r = await chiama({ type: MSG.DOMANDA_FIDUCIA, id: ' D-257 ', sessione: true, biglietto: 'x' });
  assert.deepEqual(r, { ok: true, fiducia: 'fidato', domanda: { id: 'D-257', fiducia: 'fidato' } });
  assert.deepEqual(ricevute[0].data, { op: 'fiducia', id: 'D-257', fidata: true }, 'la pagina non dichiara una sessione');
  const via = await chiama({ type: MSG.DOMANDA_FIDUCIA, id: 'D-257', fidata: false });
  assert.equal(via.fiducia, 'non_fidato');
  assert.deepEqual(ricevute[0].data, { op: 'fiducia', id: 'D-257', fidata: false });
  const vuota = await chiama({ type: MSG.DOMANDA_FIDUCIA, id: '  ' });
  assert.equal(vuota.ok, false);
  assert.equal(ricevute.length, 0);
  rispondi = () => ({ status: 400, body: { error: { status: 'INVALID_ARGUMENT', message: 'operazione «fiducia» sconosciuta', details: { reason: 'operazione_sconosciuta' } } } });
  const vecchio = await chiama({ type: MSG.DOMANDA_FIDUCIA, id: 'D-257' });
  assert.deepEqual(vecchio, { ok: false, error: 'Il server non sa ancora dare fiducia a una domanda: arriva col prossimo aggiornamento del server.' });
  rispondi = () => ({ status: 400, body: { error: { status: 'FAILED_PRECONDITION', message: 'D-257 è «aperta»: la fiducia si dà a una domanda chiusa, dopo averla letta', details: { reason: 'non_chiusa' } } } });
  assert.match((await chiama({ type: MSG.DOMANDA_FIDUCIA, id: 'D-257' })).error, /si dà a una domanda chiusa/);
});

test('rimedio (#2982): l’elenco a secco e il gesto passano solo op e id; senza id il server non si chiama', async () => {
  rispondi = (data) => ({ status: 200, body: { result: data.op === 'rimedio_fiducia'
    ? { ok: true, voci: [{ id: 'D-383', cause: ['principio'] }], escluse: 3 }
    : { ok: true, sanate: data.ids.slice(0, 1), saltate: [{ id: data.ids[1], perche: 'in lavorazione' }] } } });
  const e = await chiama({ type: MSG.DOMANDE_RIMEDIO, sessione: true });
  assert.deepEqual(e, { ok: true, voci: [{ id: 'D-383', cause: ['principio'] }] });
  assert.deepEqual(ricevute[0].data, { op: 'rimedio_fiducia' }, 'la pagina non dichiara una sessione');
  const s = await chiama({ type: MSG.DOMANDE_RIMEDIO_SANA, ids: [' D-383 ', 'D-353', 'D-383', ''] });
  assert.deepEqual(s, { ok: true, sanate: ['D-383'], saltate: [{ id: 'D-353', perche: 'in lavorazione' }] });
  assert.deepEqual(ricevute[0].data, { op: 'rimedio_fiducia_sana', ids: ['D-383', 'D-353'] });
  const vuota = await chiama({ type: MSG.DOMANDE_RIMEDIO_SANA, ids: [] });
  assert.equal(vuota.ok, false);
  assert.equal(ricevute.length, 0);
  rispondi = () => ({ status: 400, body: { error: { status: 'INVALID_ARGUMENT', message: 'operazione «rimedio_fiducia» sconosciuta', details: { reason: 'operazione_sconosciuta' } } } });
  assert.deepEqual(await chiama({ type: MSG.DOMANDE_RIMEDIO }), { ok: false, error: 'Il server non conosce ancora questo rimedio.' });
});
