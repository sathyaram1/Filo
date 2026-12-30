// La porta delle domande dell'Aiuto: passa il documento principale della scheda, mai un riquadro incorporato, che è un altro
// sito con lo stesso webContents. Le prove dal vero: tests/commenti-accessi.spec.mjs e tests/aiuto-cerca-documenti.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { daScheda } = createRequire(import.meta.url)('../../src/main/services/portaScheda.js');

test('risponde al documento principale e rifiuta un riquadro, una scheda chiusa e chi non è una scheda', async () => {
  const wc = { isDestroyed: () => false };
  const porta = daScheda(async (msg, sender, qui) => ({ ok: true, msg, stessa: qui === sender.wc }));
  assert.deepEqual(await porta(null, { wc, frame: { parent: null } }), { ok: true, msg: {}, stessa: true });
  const no = { ok: false, code: 'forbidden', error: 'forbidden' };
  assert.deepEqual(await porta({}, { wc, frame: { parent: {} } }), no);
  assert.deepEqual(await porta({}, { wc: { isDestroyed: () => true } }), no);
  assert.deepEqual(await porta({}, {}), no);
  assert.deepEqual(await porta({}, null), no);
  // Un frame già andato via lancia quando lo si interroga.
  assert.deepEqual(await porta({}, { wc, frame: { get parent() { throw new Error('andato'); } } }), no);
});
