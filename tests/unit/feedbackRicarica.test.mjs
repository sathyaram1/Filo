// #1332: una ricarica intera della lista e il giro non buttano il documento intero già in mano, e non lo fanno
// rileggere se sul server non è cambiato. Senza rete.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'shared');
require(join(SRC, 'feedback.js'));
require(join(SRC, 'feedbackLive.js'));
const LIVE = globalThis.SN_FEEDBACK_LIVE;

const intero = (v, extra = {}) => ({ _id: 'a', _updateTime: v, createdAt: '2026-10-01T00:00:00Z', status: 'labeled', name: 'A', notes: 'REPORT', ...extra });
const riga = (v, extra = {}) => ({ _id: 'a', _updateTime: v, createdAt: '2026-10-01T00:00:00Z', status: 'labeled', name: 'A', _proiezione: true, ...extra });

test('ricarica: alla stessa versione il documento intero resta e non va riletto', () => {
  const [a] = LIVE.ricarica([intero('v1')], [riga('v1')]);
  assert.equal(a.notes, 'REPORT');
  assert.ok(!a._proiezione, 'non torna riga d\'elenco');
  assert.ok(!a._dettaglioVecchio, 'niente rilettura di un documento non cambiato');
});

test('ricarica: a versione nuova lo stato nuovo si vede subito, il resto si rilegge una volta', () => {
  const [a] = LIVE.ricarica([intero('v1')], [riga('v2', { status: 'fixed' })]);
  assert.equal(a.status, 'fixed');
  assert.equal(a.notes, 'REPORT', 'la conversazione di prima resta sotto gli occhi');
  assert.ok(!a._proiezione);
  assert.equal(a._dettaglioVecchio, true);
});

test('ricarica: chi c\'è e in che ordine lo dice la lista nuova', () => {
  const b = { _id: 'b', _updateTime: 'v1', createdAt: '2026-09-01T00:00:00Z', _proiezione: true };
  const out = LIVE.ricarica([intero('v1'), { ...b, _id: 'c' }], [b, riga('v1')]);
  assert.deepEqual(out.map((x) => x._id), ['b', 'a']);
});

test('il giro: una riga alla stessa versione del documento intero non lo segna da rileggere', () => {
  const [a] = LIVE.applyChanges([intero('v2')], { fresh: [riga('v2')] });
  assert.ok(!a._dettaglioVecchio);
  const [b] = LIVE.applyChanges([intero('v2')], { fresh: [riga('v3')] });
  assert.equal(b._dettaglioVecchio, true);
});
