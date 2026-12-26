// Il soccorso del clic sulla fila che Windows dà alla cornice (#3059): dal messaggio del sistema al comando colpito, e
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
const { nellaBarra } = require('../../src/main/puntoNellaBarra.js');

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

test('a scala 1,25 il punto fisico dello schermo cade sul pulsante giusto, non su quello dei pixel presi per DIP', () => {
  const win = finestra({ contenuto: { x: 100, y: 50 } });
  const aScala = (scaleFactor) => ({ getDisplayMatching: () => ({ scaleFactor }) });
  // Il centro del «+» visto dalla barra: (398, 26) → DIP (498, 76) → fisico (622,5, 95).
  const fisico = { x: 622, y: 95 };
  const cade = (screen) => C.siClicca(nellaBarra(C.daFisico(fisico, win, screen), win), ZONE.slice(1));
  assert.equal(cade(aScala(1.25)), true);
  assert.equal(cade(aScala(1)), false, 'senza la scala lo stesso punto finirebbe altrove');
  // La conversione del sistema, quando c'è, vince sul fattore di scala.
  assert.equal(cade({ ...aScala(3), screenToDipPoint: (q) => ({ x: q.x / 1.25, y: q.y / 1.25 }) }), true);
});

test('il punto della barra toglie l\'angolo della finestra e divide per lo zoom', () => {
  assert.deepEqual(nellaBarra({ x: 300, y: 100 }, finestra({ contenuto: { x: 100, y: 50 }, zoom: 2 })), { x: 100, y: 25 });
  assert.equal(nellaBarra(null, finestra()), null);
  assert.equal(nellaBarra({ x: NaN, y: 1 }, finestra()), null);
});

test('un clic nello spazio libero della fila, che trascina davvero, non è di nessun comando', () => {
  assert.equal(C.siClicca({ x: 500, y: 20 }, ZONE), false);
  assert.equal(C.siClicca({ x: 50, y: 4 }, ZONE), false);
  assert.equal(C.siClicca({ x: 384, y: 12 }, ZONE), true, 'il primo pixel è del pulsante che comincia lì');
  assert.equal(C.siClicca({ x: 50, y: 20 }, []), false);
  assert.equal(C.siClicca(null, ZONE), false);
});

test('dalla barra passano solo rettangoli ben fatti', () => {
  const r = C.zoneValide([
    { x: 1, y: 2, w: 3, h: 4, altro: 'x' },
    { x: 'no', y: 2, w: 3, h: 4 },
    { x: 1, y: 2, w: 0, h: 4 },
    null,
  ]);
  assert.deepEqual(r, [{ x: 1, y: 2, w: 3, h: 4 }]);
  assert.deepEqual(C.zoneValide('x'), []);
});

test('il conto dal puntatore alla barra sta in un posto solo: il soccorso e il puntatore lo chiamano', () => {
  const leggi = (f) => readFileSync(join(ROOT, 'src', 'main', f), 'utf8');
  for (const f of ['ipc.js', 'clicNellaCornice.js', 'popup-menu.js']) {
    assert.match(leggi(f), /require\('\.\/puntoNellaBarra'\)/, f);
    assert.doesNotMatch(leggi(f), /getZoomFactor\(\)[^\n]*\n?[^\n]*\/ z\b/, f);
  }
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

// #2097 — anche il tasto destro sulla zona di trascinamento arriva in pixel fisici: una conversione sola per i due.
test('il tasto destro che arriva dal sistema passa dalla stessa conversione del clic soccorso', () => {
  const src = readFileSync(join(ROOT, 'src', 'main', 'clicNellaCornice.js'), 'utf8');
  const da = src.indexOf("win.on('system-context-menu'");
  const pezzo = src.slice(da, src.indexOf('\n  });', da));
  assert.match(pezzo, /nellaBarra\(daFisico\(/);
  assert.doesNotMatch(pezzo, /getContentBounds/, 'una sottrazione senza conversione apre il menu lontano dal puntatore');
});

test('il soccorso si aggancia solo su Windows,con l\'altro lato scritto', () => {
  const src = readFileSync(join(ROOT, 'src', 'main', 'clicNellaCornice.js'), 'utf8');
  assert.match(src, /if \(process\.platform === 'win32'\) \{[\s\S]*hookWindowMessage\(msg[\s\S]*\} else \{/);
});
