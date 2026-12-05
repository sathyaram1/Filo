// Il campo si riconosce da quello che la scheda disegna (#1124.3): un riquadro tutto di un colore no, anche col
// cursore che lampeggia; un bordo, un fondo diverso dai dintorni o un segnaposto sì.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { riconoscibile, disegnato, MARGINE } = require('../../src/main/campoDisegnato.js');

function tela(w, h, fondo = [255, 255, 255]) {
  const dati = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) dati.set([...fondo, 255], i * 4);
  return {
    dati, larghezza: w, altezza: h,
    pinta(x0, y0, x1, y1, c) {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) dati.set([...c, 255], (y * w + x) * 4);
    },
  };
}

test('tutto di un colore, col solo cursore, non è un campo', () => {
  const t = tela(206, 36);
  assert.equal(riconoscibile({ ...t, minimo: 60 }), false);
  t.pinta(10, 6, 11, 30, [0, 0, 0]);
  assert.equal(riconoscibile({ ...t, minimo: 60 }), false, 'il cursore da solo');
  // Variazioni minime (sfumature, rumore di compressione) non contano.
  t.pinta(20, 3, 180, 33, [250, 248, 252]);
  assert.equal(riconoscibile({ ...t, minimo: 60 }), false);
});

test('un bordo, il fondo diverso dai dintorni o il segnaposto fanno un campo', () => {
  const bordo = tela(206, 36);
  bordo.pinta(3, 3, 203, 4, [118, 118, 118]);
  bordo.pinta(3, 32, 203, 33, [118, 118, 118]);
  assert.equal(riconoscibile({ ...bordo, minimo: 60 }), true);

  const fondo = tela(206, 36);
  fondo.pinta(3, 3, 203, 33, [232, 240, 254]);
  assert.equal(riconoscibile({ ...fondo, minimo: 60 }), true);

  const segnaposto = tela(206, 36, [32, 33, 36]);
  for (let x = 12; x < 90; x += 3) segnaposto.pinta(x, 12, x + 2, 24, [154, 160, 166]);
  assert.equal(riconoscibile({ ...segnaposto, minimo: 60 }), true);
});

test('la cattura si chiede intorno al campo, dentro la vista; una cattura fallita o vuota vale «non si vede»', async () => {
  const chieste = [];
  const img = (w, h, dati) => ({ isEmpty: () => false, getSize: () => ({ width: w, height: h }), toBitmap: () => dati, resize: () => img(w, h, dati) });
  const wc = {
    capturePage: async (r) => {
      chieste.push(r);
      const t = tela(r.width * 2, r.height * 2);
      t.pinta(0, 0, r.width * 2, 2, [0, 0, 0]);
      return img(r.width, r.height, t.dati);
    },
  };
  assert.equal(await disegnato(wc, { x: 40, y: 50, width: 200, height: 30 }, { width: 800, height: 600 }), true);
  assert.deepEqual(chieste[0], { x: 40 - MARGINE, y: 50 - MARGINE, width: 200 + 2 * MARGINE, height: 30 + 2 * MARGINE });
  await disegnato(wc, { x: 1, y: 590, width: 200, height: 30 }, { width: 800, height: 600 });
  assert.deepEqual(chieste[1], { x: 0, y: 590 - MARGINE, width: 201 + MARGINE, height: 10 + MARGINE });

  assert.equal(await disegnato({ capturePage: async () => { throw new Error('x'); } }, { x: 0, y: 0, width: 10, height: 10 }, { width: 80, height: 60 }), false);
  assert.equal(await disegnato({ capturePage: async () => ({ isEmpty: () => true }) }, { x: 0, y: 0, width: 10, height: 10 }, { width: 80, height: 60 }), false);
});
