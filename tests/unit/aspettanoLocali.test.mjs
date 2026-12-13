// I lavori server che restano locali stanno in Aspettano (#3203): fermi sull'owner finché non li dichiara fidati, col
// segno dell'indice del server, dal giorno in cui il server li ha visti così; il resto delle regole del fermo resta.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'feedbackStatus.js'));
require(join(ROOT, 'src', 'shared', 'feedbackThread.js'));
require(join(ROOT, 'src', 'shared', 'manageReview.js'));
const MR = globalThis.SN_MANAGE_REVIEW;

const VISTO = Date.parse('2026-12-03T09:00:00Z');
const segno = { motivi: ['feedback non fidato', 'ramo non pulito'], ruolo: 'new-work', atMs: VISTO, cause: [] };
const lavoro = (extra = {}) => Object.assign({ _id: 'loc', seq: 2469, subSeq: 3, status: 'todo', localOnly: { by: 'owner', at: 1 } }, extra);

test('un lavoro server col segno «resta locale» sta in Aspettano, fermo sull’owner, dal giorno in cui il server l’ha visto così', () => {
  const opts = { locali: { loc: segno }, lavoriServer: true };
  assert.equal(MR.fermoSullOwner(lavoro(), opts), 'locale');
  assert.equal(MR.manageTabFor(lavoro(), opts), 'waiting');
  assert.deepEqual(MR.fermoLocale(lavoro(), opts).motivi, segno.motivi);
  assert.equal(MR.fermoDalMs(lavoro({ updatedAt: '2026-12-13T10:00:00Z' }), opts), VISTO);
  // In Aspettano il più vecchio sta in cima, anche se la scheda è stata scritta dopo.
  const domanda = { _id: 'd', seq: 5, status: 'todo', domandeBloccanti: ['D-1'], updatedAt: '2026-12-10T10:00:00Z' };
  assert.deepEqual(MR.listForManageTab([domanda, lavoro({ updatedAt: '2026-12-13T10:00:00Z' })], 'waiting', opts).map((f) => f._id), ['loc', 'd']);
  // Il segno scritto sulla scheda (server di prima dell'indice) vale lo stesso.
  assert.equal(MR.manageTabFor(lavoro({ restaLocale: segno }), { lavoriServer: true }), 'waiting');
});

test('senza segno, coi lavori server spenti, o ripartito, il lavoro resta nella Fila', () => {
  assert.equal(MR.manageTabFor(lavoro(), { locali: {}, lavoriServer: true }), 'queue');
  // L'indice vince sul segno rimasto sulla scheda: tolto dall'indice, non è più fermo.
  assert.equal(MR.manageTabFor(lavoro({ restaLocale: segno }), { locali: {}, lavoriServer: true }), 'queue');
  assert.equal(MR.manageTabFor(lavoro(), { locali: { loc: segno }, lavoriServer: false }), 'queue');
  assert.equal(MR.fermoSullOwner(lavoro({ status: 'working' }), { locali: { loc: segno }, lavoriServer: true }), '');
  assert.equal(MR.fermoSullOwner(lavoro({ localOnly: null }), { locali: { loc: segno }, lavoriServer: true }), '');
});

test('una domanda che lo ferma vince: si risponde lì, una volta sola', () => {
  const opts = { locali: { loc: segno }, lavoriServer: true };
  const f = lavoro({ domandeBloccanti: ['D-7'] });
  assert.equal(MR.fermoSullOwner(f, opts), 'domanda');
  assert.equal(MR.fermoLocale(f, opts), null);
});
