// #2406 — i nomi delle uscite audio si leggono solo mentre Filo porta il suono di una scheda altrove, e mai dalla pagina
// (src/main/services/nomiUscite.js). In Electron: tests/volume-scheda.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const N = createRequire(import.meta.url)('../../src/main/services/nomiUscite.js');
const RADIO = 'https://radio.example';

test('una lettura della pagina già partita finisce prima che i nomi si aprano; una nuova aspetta che si richiudano', async () => {
  const wc = {};
  assert.equal(N.legge(wc, RADIO), true);
  let aperti = false;
  const p = N.apri(wc, RADIO).then((si) => { aperti = si; });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual([aperti, N.leggibili(wc, RADIO)], [false, false], 'Chromium sta ancora rispondendo alla pagina');
  assert.equal(N.legge(wc, RADIO), false, 'e intanto non ne parte un\'altra');
  N.letto(wc, `${RADIO}/`);
  await p;
  assert.deepEqual([aperti, N.leggibili(wc, `${RADIO}/`)], [true, true]);
  assert.equal(N.legge(wc, RADIO), false);
  assert.equal(N.legge(wc, 'https://altro.example'), true, 'un riquadro di un altro sito non c\'entra');
  N.chiudi(wc, RADIO);
  assert.deepEqual([N.leggibili(wc, RADIO), N.legge(wc, RADIO)], [false, true]);
});

test('due lettori che si spostano insieme: il primo che finisce non chiude i nomi all\'altro', async () => {
  const wc = {};
  await Promise.all([N.apri(wc, RADIO), N.apri(wc, RADIO)]);
  N.chiudi(wc, RADIO);
  assert.equal(N.leggibili(wc, RADIO), true);
  N.chiudi(wc, RADIO);
  assert.equal(N.leggibili(wc, RADIO), false);
});

test('una lettura che non finisce mai non blocca lo spostamento, e un frame senza origine non apre niente', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const wc = {};
  N.legge(wc, RADIO);
  const p = N.apri(wc, RADIO);
  t.mock.timers.tick(1400);
  assert.equal(N.leggibili(wc, RADIO), false);
  t.mock.timers.tick(200);
  assert.equal(await p, true);
  assert.equal(N.leggibili(wc, RADIO), true);
  t.mock.timers.tick(3100);
  assert.equal(N.leggibili(wc, RADIO), false, 'da soli si richiudono');
  assert.equal(await N.apri(wc, 'null'), false);
  assert.equal(await N.apri(wc, ''), false);
});
