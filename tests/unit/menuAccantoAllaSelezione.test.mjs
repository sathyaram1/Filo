// Sentinella (#1450): col tasto destro su un testo selezionato il menu si apre sotto la selezione, o sopra se sotto non
// ci sta, senza coprirla; oltre la distanza massima dal puntatore si apre al puntatore (`null`).
// Regole: patterns/il-menu-del-tasto-destro-sta-in-uno-strato-sopra-la-scheda.md

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/overlayPlacement.js');
const { accantoAllaSelezione: accanto } = globalThis.SN_PLACE;

const RIGA = 20;
const base = { visW: 240, visH: 200, vw: 1000, vh: 700, distanza: 2 * RIGA };
const copre = (p, h, sel) => p.top < sel.y + sel.h && p.top + h > sel.y;

test('una riga selezionata, tasto destro nel mezzo: sotto la riga, all\'altezza orizzontale del puntatore', () => {
  const sel = { x: 100, y: 300, w: 300, h: RIGA };
  const p = accanto({ ...base, x: 250, y: 310, sel });
  assert.equal(p.lato, 'sotto');
  assert.equal(p.left, 250);
  assert.ok(p.top >= sel.y + sel.h, `menu a ${p.top}`);
  assert.ok(p.top - 310 <= base.distanza);
  assert.equal(copre(p, base.visH, sel), false);
});

test('in fondo alla finestra: sopra la selezione, senza coprirla', () => {
  const sel = { x: 100, y: 640, w: 300, h: RIGA };
  const p = accanto({ ...base, x: 250, y: 650, sel });
  assert.equal(p.lato, 'sopra');
  assert.ok(p.top + base.visH <= sel.y, `menu fino a ${p.top + base.visH}`);
  assert.equal(copre(p, base.visH, sel), false);
});

test('un paragrafo intero, tasto destro nel mezzo: oltre la distanza, il menu va al puntatore', () => {
  const sel = { x: 100, y: 200, w: 600, h: 10 * RIGA };
  assert.equal(accanto({ ...base, x: 250, y: 300, sel }), null);
});

test('più righe col puntatore sulla prima: sotto è lontano, sopra è vicino', () => {
  const sel = { x: 100, y: 300, w: 300, h: 4 * RIGA };
  const p = accanto({ ...base, x: 250, y: 310, sel });
  assert.equal(p.lato, 'sopra');
  assert.equal(copre(p, base.visH, sel), false);
});

test('una selezione lontana dal puntatore non sposta il menu', () => {
  const sel = { x: 100, y: 50, w: 300, h: RIGA };
  assert.equal(accanto({ ...base, x: 250, y: 500, sel }), null);
});

test('distanza 0 (impostazione a zero): sempre al puntatore', () => {
  const sel = { x: 100, y: 300, w: 300, h: RIGA };
  assert.equal(accanto({ ...base, distanza: 0, x: 250, y: 310, sel }), null);
});

test('un menu alto che non sta intero da nessun lato: il lato con più posto, col tetto che lo fa scorrere dentro', () => {
  const sel = { x: 100, y: 330, w: 300, h: RIGA };
  const p = accanto({ ...base, visH: 600, x: 250, y: 340, sel });
  assert.equal(p.lato, 'sotto');
  assert.ok(p.limite < 600 && p.limite >= 96);
  assert.ok(p.top + p.limite <= base.vh);
  const q = accanto({ ...base, visH: p.limite, x: 250, y: 340, sel, lato: 'sotto' });
  assert.equal(copre(q, p.limite, sel), false);
});

test('il lato scelto si tiene quando il menu cresce, e sopra il fondo resta attaccato alla selezione', () => {
  const sel = { x: 100, y: 640, w: 300, h: RIGA };
  const prima = accanto({ ...base, x: 250, y: 650, sel });
  const dopo = accanto({ ...base, visH: 400, x: 250, y: 650, sel, lato: prima.lato });
  assert.equal(dopo.lato, 'sopra');
  assert.equal(dopo.top + 400, prima.top + base.visH);
});

test('il lato vicino è troppo basso per la spiegazione che sta arrivando: il menu va al puntatore (#4316)', () => {
  const sel = { x: 100, y: 240, w: 600, h: 15 * RIGA };
  assert.equal(accanto({ ...base, x: 250, y: 250, sel }).lato, 'sopra');
  assert.equal(accanto({ ...base, x: 250, y: 250, sel, serve: 350 }), null);
});

test('vicino al bordo destro il menu rientra, e la riga del nome al passaggio ha il suo posto sopra il menu', () => {
  const sel = { x: 700, y: 300, w: 290, h: RIGA };
  const p = accanto({ ...base, x: 980, y: 310, sel, sopraIlMenu: 24 });
  assert.equal(p.left, base.vw - base.visW - 8);
  assert.ok(p.top - 24 >= sel.y + sel.h, 'la riga del nome non copre la selezione');
});

test('numeri mancanti: nessuna posa accanto', () => {
  assert.equal(accanto({ ...base, x: 1, y: 1, sel: null }), null);
  assert.equal(accanto({ ...base, x: 1, y: 1, sel: { x: 'a', y: 1, w: 1, h: 1 } }), null);
});
