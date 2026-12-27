// La ricerca della pagina di una scheda (tests/helpers/schede.mjs) con tante schede a riposo, che non rispondono mai.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paginaDellaScheda } from '../helpers/schede.mjs';

const pagina = (url, bersaglio) => ({
  url: () => url,
  context: () => ({
    newCDPSession: () => (bersaglio
      ? Promise.resolve({ send: async () => ({ targetInfo: { targetId: bersaglio } }), detach: async () => {} })
      : new Promise(() => {})),
  }),
});
const app = (pagine, cercata) => ({ evaluate: async () => cercata, windows: () => pagine });

test('venti schede a riposo costano una sola attesa, non una a testa e non a ogni ricerca', async () => {
  const pagine = Array.from({ length: 20 }, (_, i) => pagina(`http://sito.test/${i}`));
  let t = Date.now();
  assert.equal(await paginaDellaScheda(app(pagine, { id: 'nuova', url: '' }), 1), null);
  assert.ok(Date.now() - t < 6000, `la prima ricerca ha preso ${Date.now() - t} ms`);
  t = Date.now();
  assert.equal(await paginaDellaScheda(app(pagine, { id: 'nuova', url: '' }), 1), null);
  assert.ok(Date.now() - t < 1000, `la seconda ricerca ha preso ${Date.now() - t} ms`);
  const nuova = pagina('http://sito.test/nuova', 'nuova');
  assert.equal(await paginaDellaScheda(app([...pagine, nuova], { id: 'nuova', url: '' }), 1), nuova);
});

test('due pagine con lo stesso indirizzo si distinguono dal bersaglio, e `vale` scarta le altre', async () => {
  const a = pagina('http://sito.test/', 'a');
  const b = pagina('http://sito.test/', 'b');
  assert.equal(await paginaDellaScheda(app([a, b], { id: 'b', url: 'http://sito.test/' }), 1), b);
  assert.equal(await paginaDellaScheda(app([a, b], { id: 'b', url: 'http://sito.test/' }), 1, (p) => p !== b), null);
});
