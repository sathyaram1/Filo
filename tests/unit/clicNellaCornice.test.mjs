// Il soccorso del clic sulla fila che Windows dà alla cornice (#3059): dal messaggio del sistema alla scheda colpita, e
// una sola rigenerazione delle zone per raffica. Il lato Windows vero non si prova da qui: lo dice il report.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const C = require('../../src/main/clicNellaCornice.js');

function lParam(x, y) {
  const b = Buffer.alloc(8);
  b.writeInt16LE(x, 0);
  b.writeInt16LE(y, 2);
  return b;
}
function wParam(ht) {
  const b = Buffer.alloc(8);
  b.writeUInt32LE(ht, 0);
  return b;
}

const ZONE = [
  { x: 20, y: 8, w: 360, h: 32 },
  { x: 384, y: 12, w: 28, h: 28 },
];
function finestra({ contenuto = { x: 0, y: 0 }, zoom = 1 } = {}) {
  return {
    isDestroyed: () => false, getContentBounds: () => contenuto, getBounds: () => contenuto,
    webContents: { getZoomFactor: () => zoom },
  };
}

test('il punto del messaggio esce con segno: un secondo schermo a sinistra ha x negativa', () => {
  assert.deepEqual(C.puntoDaLParam(lParam(-100, 300)), { x: -100, y: 300 });
  assert.equal(C.hitTestDaWParam(wParam(C.HTCAPTION)), 2);
  assert.equal(C.puntoDaLParam(Buffer.alloc(2)), null);
  assert.equal(C.puntoDaLParam('x'), null);
});

test('a scala 1,25 il punto fisico dello schermo cade sulla scheda giusta, non su quella dei pixel presi per DIP', () => {
  const contenuto = { x: 100, y: 50, width: 1280, height: 840 };
  // Il centro della scheda 2 visto dalla barra: (360, 24) → DIP (460, 74) → fisico (575, 92,5).
  const fisico = { x: 575, y: 92 };
  const p = C.nellaBarra(fisico, { contenuto, scala: 1.25 });
  assert.equal(C.schedaColpita(p, SCHEDE), '2');
  // Senza la scala lo stesso punto finirebbe fuori dalla fila.
  assert.equal(C.schedaColpita(C.nellaBarra(fisico, { contenuto, scala: 1 }), SCHEDE), null);
  // La conversione del sistema, quando c'è, vince sul fattore di scala.
  const aDip = (q) => ({ x: q.x / 1.25, y: q.y / 1.25 });
  assert.equal(C.schedaColpita(C.nellaBarra(fisico, { contenuto, scala: 3, aDip }), SCHEDE), '2');
  // Lo zoom della barra divide ancora.
  assert.deepEqual(C.nellaBarra({ x: 300, y: 100 }, { contenuto: { x: 100, y: 50 }, zoom: 2 }), { x: 100, y: 25 });
});

test('un clic fuori dalle schede (lo spazio libero della fila, che trascina davvero) non colpisce niente', () => {
  assert.equal(C.schedaColpita({ x: 500, y: 20 }, SCHEDE), null);
  assert.equal(C.schedaColpita({ x: 50, y: 4 }, SCHEDE), null);
  assert.equal(C.schedaColpita({ x: 200, y: 20 }, SCHEDE), '2', 'il bordo sinistro è della scheda che comincia lì');
  assert.equal(C.schedaColpita({ x: 50, y: 20 }, []), null);
  assert.equal(C.schedaColpita(null, SCHEDE), null);
});

test('dalla barra passano solo rettangoli ben fatti', () => {
  const r = C.rettangoliValidi([
    { id: 7, x: 1, y: 2, w: 3, h: 4 },
    { id: '', x: 1, y: 2, w: 3, h: 4 },
    { id: 'a', x: 'no', y: 2, w: 3, h: 4 },
    { id: 'b', x: 1, y: 2, w: 0, h: 4 },
    null,
    { id: { x: 1 }, x: 1, y: 2, w: 3, h: 4 },
  ]);
  assert.deepEqual(r, [{ id: '7', x: 1, y: 2, w: 3, h: 4 }]);
  assert.deepEqual(C.rettangoliValidi('x'), []);
});

test('una raffica di richieste fa una rigenerazione sola, e la successiva ne fa un\'altra', () => {
  const timer = [];
  let inviate = 0;
  const chiedi = C.creaRaffica(() => { inviate += 1; }, { attesa: 150, timer: (fn, ms) => timer.push({ fn, ms }) });
  assert.equal(chiedi(), true);
  assert.equal(chiedi(), false);
  assert.equal(chiedi(), false);
  assert.equal(timer.length, 1);
  assert.equal(timer[0].ms, 150);
  assert.equal(inviate, 0);
  timer[0].fn();
  assert.equal(inviate, 1);
  assert.equal(chiedi(), true);
  timer[1].fn();
  assert.equal(inviate, 2);
});

test('il soccorso si aggancia solo su Windows, con l\'altro lato scritto', () => {
  const src = readFileSync(join(ROOT, 'src', 'main', 'clicNellaCornice.js'), 'utf8');
  assert.match(src, /if \(process\.platform === 'win32'\) \{[\s\S]*hookWindowMessage\(WM_NCLBUTTONDOWN[\s\S]*\} else \{/);
  assert.equal(C.WM_NCLBUTTONDOWN, 0x00A1);
});
