// #3148 § 6.3: il segno «chiesto dall'utente» segue le attese e non esce dal suo giro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { suRichiesta, richiesta } = require('../../src/main/services/suRichiesta.js');

test('dentro suRichiesta il segno c’è anche dopo le attese e nei timer; fuori no', async () => {
  assert.equal(richiesta(), false);
  const dentro = await suRichiesta(async () => {
    await new Promise((r) => setTimeout(r, 5));
    const nelTimer = await new Promise((r) => setTimeout(() => r(richiesta()), 1));
    return [richiesta(), nelTimer];
  });
  assert.deepEqual(dentro, [true, true]);
  assert.equal(richiesta(), false);
});

test('una chiamata partita da sola mentre una richiesta è in volo non prende il segno', async () => {
  let daSola = null;
  const volo = suRichiesta(() => new Promise((r) => setTimeout(r, 10)));
  await Promise.resolve().then(() => { daSola = richiesta(); });
  await volo;
  assert.equal(daSola, false);
});
