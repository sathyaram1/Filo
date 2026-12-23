// Cosa una pagina ha mandato in rete, prima di spegnerla (src/main/tabs/inviiDellaPagina.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const I = require('../../src/main/tabs/inviiDellaPagina.js');
let n = 0;
const richiesta = (id, altro = {}) => ({ id: ++n, webContentsId: id, url: 'https://sito.example/su', method: 'POST', resourceType: 'xhr', ...altro });
const grande = [{ bytes: Buffer.alloc(I.PESANTE) }];

test('un caricamento in corso tiene sveglia la pagina per tutto il tempo, e fra un pezzo e l\'altro', () => {
  const r = richiesta(1, { uploadData: grande });
  I.parte(r);
  const ora = Date.now();
  assert.equal(I.staMandando(1, ora + 3 * 3_600_000), true);
  I.finita(r);
  assert.equal(I.staMandando(1, Date.now() + I.FRA_I_PEZZI_MS / 2), true);
  assert.equal(I.staMandando(1, Date.now() + I.FRA_I_PEZZI_MS + 1000), false);
  I.parte(richiesta(2, { uploadData: [{ file: '/tmp/film.mp4' }] }));
  assert.equal(I.staMandando(2, ora + 3_600_000), true);
});

test('un filo tenuto aperto con un invio piccolo la tiene sveglia solo per poco, e una lettura mai', () => {
  const ora = Date.now();
  I.parte(richiesta(3, { uploadData: [{ bytes: Buffer.from('ping') }] }));
  assert.equal(I.staMandando(3, ora), true);
  assert.equal(I.staMandando(3, ora + I.PICCOLA_VIVA_MS + 1000), false);
  I.parte(richiesta(4, { method: 'GET' }));
  assert.equal(I.staMandando(4, ora), false);
  assert.equal(I.staMandando(999, ora), false);
});

test('la pagina che risponde a un modulo si riconosce, anche tornandoci; un rimando dopo l\'invio no', () => {
  const doc = (id, metodo, url) => I.parte({ id, webContentsId: 5, url, method: metodo, resourceType: 'mainFrame' });
  doc(100, 'POST', 'https://negozio.example/ordine');
  I.arrivata(5, 'https://negozio.example/ordine');
  assert.equal(I.nataDaUnModulo(5, 'https://negozio.example/ordine#fatto'), true);
  doc(101, 'GET', 'https://negozio.example/');
  I.arrivata(5, 'https://negozio.example/');
  assert.equal(I.nataDaUnModulo(5, 'https://negozio.example/'), false);
  I.arrivata(5, 'https://negozio.example/ordine');
  assert.equal(I.nataDaUnModulo(5, 'https://negozio.example/ordine'), true);
  doc(102, 'POST', 'https://negozio.example/accedi');
  doc(102, 'GET', 'https://negozio.example/conto');
  I.arrivata(5, 'https://negozio.example/conto');
  assert.equal(I.nataDaUnModulo(5, 'https://negozio.example/conto'), false);
  doc(103, 'GET', 'https://negozio.example/ordine');
  I.arrivata(5, 'https://negozio.example/ordine');
  assert.equal(I.nataDaUnModulo(5, 'https://negozio.example/ordine'), false);
});
