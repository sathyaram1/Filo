// #1076, giro 1 della verifica: il voto dato con l'account Google prima del passaggio all'identità dell'installazione
// si ritira al primo voto o ritiro (altrimenti conta doppio e non si toglie più), e i tetti della riapertura li dice chi
// li tiene, col numero. Stesso harness di boardEsitoGesti.test.mjs: handler registrato con `on`/`ctx` finti.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const SHARED = join(__dirname, '..', '..', 'src', 'shared');
require(join(SHARED, 'constants.js'));
require(join(SHARED, 'messages.js'));
require(join(SHARED, 'chatErrors.js'));
const { MSG } = globalThis.SN_MSG;

const auth = require(join(__dirname, '..', '..', 'src', 'main', 'auth', 'google-auth.js'));
let owner;
auth.isSignedIn = () => true;
auth.getIdToken = async () => 'tok-google';
auth.getUid = async () => 'uid-google';
auth.isAdmin = () => owner;
const identita = require(join(__dirname, '..', '..', 'src', 'main', 'auth', 'anon-auth.js'));
identita.getIdToken = async () => 'tok-installazione';
identita.getUid = async () => 'uid-installazione';
const Defaults = require(join(__dirname, '..', '..', 'src', 'main', 'services', 'defaultsStore.js'));
Defaults.getApertoATutti = async () => ({ risposto: true, aperto: true });

let votes;       // la mappa `votes` della scheda, come la rilegge il main
let ritiri;      // [uid, idToken] di ogni ritiro scritto
let risposta;    // l'esito della callable di riapertura
let chiamate;

beforeEach(() => {
  owner = false;
  votes = {};
  ritiri = [];
  risposta = { ok: true, feedbackId: 'fb-figlio', num: '#8' };
  chiamate = [];
});

globalThis.SN_WALLET_MAIN = {
  haPortafoglio: () => true,
  chiama: async (nome, data) => { chiamate.push([nome, data]); return risposta; },
};
globalThis.SN_FEEDBACK = {
  castVote: async (id, { uid, vote }) => { votes[uid] = { vote, at: 'ora', credibilitySnapshot: 1 }; },
  clearVote: async (id, uid, { idToken }) => { ritiri.push([uid, idToken]); delete votes[uid]; return true; },
  castReopenRequest: async () => ({}),
  clearReopenRequest: async () => true,
  submit: async () => ({ id: 'fb-figlio' }),
  getPublic: async () => ({ _id: 'fb-1', seq: 7, status: 'done', votes }),
  rest: { FIRESTORE_BASE: 'https://example.invalid/v1', API_KEY: 'k', VIEW_COLLECTION: 'feedback-public' },
  fsDocToObject: (d) => d,
};
globalThis.SN_MANAGE_REVIEW = {
  hasReopenRequest: () => false,
  canReopen: () => true,
  listBoardTab: (list) => list,
};
globalThis.fetch = async () => ({ ok: true, json: async () => ({ votes: { ...votes } }) });

const handlers = new Map();
require(join(__dirname, '..', '..', 'src', 'main', 'services', 'handlers', 'board.js'))(
  (type, fn) => handlers.set(type, fn), { MSG });
const BACHECA = 'filo://board/board.html';
const gesto = (type, msg) => handlers.get(type)(msg, null, BACHECA);

test('il voto dato con l\'account Google si ritira quando l\'installazione vota: non conta doppio', async () => {
  votes = { 'uid-google': { vote: 'works', at: 'prima', credibilitySnapshot: 1 } };
  const r = await gesto(MSG.BOARD_CAST_VOTE, { id: 'fb-1', vote: 'broken' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(Object.keys(r.votes), ['uid-installazione']);
  assert.equal(r.votes['uid-installazione'].vote, 'broken');
  // Il ritiro del vecchio voto parte con la credenziale di quell'account, l'unica che le regole accettano per lui.
  assert.deepEqual(ritiri, [['uid-google', 'tok-google']]);
});

test('ritirare il voto toglie anche quello dato con l\'account Google', async () => {
  votes = { 'uid-google': { vote: 'works', at: 'prima', credibilitySnapshot: 1 } };
  const r = await gesto(MSG.BOARD_CLEAR_VOTE, { id: 'fb-1' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.votes, {});
});

test('senza un vecchio voto non si scrive niente in più', async () => {
  await gesto(MSG.BOARD_CAST_VOTE, { id: 'fb-1', vote: 'works' });
  assert.deepEqual(ritiri, []);
});

test('la bacheca sa qual è l\'account con cui si votava prima', async () => {
  const r = await gesto(MSG.BOARD_IDENTITA, {});
  assert.equal(r.uid, 'uid-installazione');
  assert.equal(r.uidAccount, 'uid-google');
});

test('il tetto delle riaperture del giorno si dice col numero', async () => {
  risposta = { ok: false, reason: 'daily_limit', max: 10 };
  const r = await gesto(MSG.BOARD_REOPEN, { id: 'fb-1', text: 'Ancora rotto.' });
  assert.equal(r.ok, false);
  assert.match(r.error, /10 fix/);
  assert.match(r.error, /domani/);
});

test('un testo lungo lo giudica il server, che dice il suo tetto: l\'app non lo ferma prima senza numero', async () => {
  risposta = { ok: false, reason: 'text_too_long', max: 12000 };
  const r = await gesto(MSG.BOARD_REOPEN, { id: 'fb-1', text: 'x'.repeat(10500) });
  assert.equal(chiamate.length, 1, 'la riapertura deve arrivare al server');
  assert.match(r.error, /12000/);
});
