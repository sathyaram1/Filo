// Il tasto del mouse premuto si legge da `button` (Electron 44) o dai modificatori (fino alla 33): chi lo legge altrove
// perde il tasto destro dei permessi (#591.4) e il trascinamento di una scheda verso la barra laterale.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { tastoPremuto, apreIlMenu, inputDelMenu } = createRequire(import.meta.url)('../../src/main/tastoDelMouse.js');

// #3086: lo stesso gesto apre il menu di Filo per il preload (MouseEvent) e per il main (input-event), su ogni sistema.
test('il gesto del menu: destro ovunque, Ctrl+clic solo su Mac, tasto Menu e Maiusc+F10', () => {
  for (const p of ['win32', 'linux', 'darwin']) {
    assert.equal(apreIlMenu({ pulsante: 2 }, p), true, p);
    assert.equal(apreIlMenu({ pulsante: 0 }, p), false, p);
    assert.equal(apreIlMenu({ pulsante: 1 }, p), false, p);
    assert.equal(apreIlMenu({ pulsante: 0, ctrl: true }, p), p === 'darwin', `Ctrl+clic su ${p}`);
    assert.equal(apreIlMenu({ tasto: { key: 'ContextMenu' } }, p), true, p);
    assert.equal(apreIlMenu({ tasto: { key: 'F10', shiftKey: true } }, p), true, p);
    assert.equal(apreIlMenu({ tasto: { key: 'F10' } }, p), false, p);
    assert.equal(apreIlMenu({ tasto: { key: 'Enter' } }, p), false, p);
  }
  assert.equal(apreIlMenu(), false);
  assert.equal(inputDelMenu({ type: 'mouseDown', button: 'right' }), true);
  assert.equal(inputDelMenu({ type: 'mouseDown', modifiers: ['rightbuttondown'] }), true);
  assert.equal(inputDelMenu({ type: 'mouseDown', button: 'left' }), false);
  assert.equal(inputDelMenu({ type: 'mouseUp', button: 'right' }), false);
  assert.equal(inputDelMenu({ type: 'rawKeyDown', key: 'ContextMenu' }), true);
  assert.equal(inputDelMenu({ type: 'keyDown', key: 'F10', modifiers: ['shift'] }), true);
  assert.equal(inputDelMenu({ type: 'keyDown', key: 'F10', shift: true }), true);
  assert.equal(inputDelMenu({ type: 'keyDown', key: 'a' }), false);
});

test('il tasto premuto arriva da button o dai modificatori; senza tasti è null', () => {
  assert.equal(tastoPremuto({ type: 'mouseDown', button: 'right', x: 1, y: 2 }), 'right');
  assert.equal(tastoPremuto({ type: 'mouseMove', button: 'left' }), 'left');
  assert.equal(tastoPremuto({ type: 'mouseMove', button: 'none' }), null);
  assert.equal(tastoPremuto({ type: 'mouseDown', modifiers: ['rightbuttondown'] }), 'right');
  assert.equal(tastoPremuto({ type: 'mouseMove', modifiers: ['shift', 'leftButtonDown'] }), 'left');
  assert.equal(tastoPremuto({ type: 'mouseMove', modifiers: ['shift'] }), null);
  assert.equal(tastoPremuto({ type: 'mouseMove' }), null);
  assert.equal(tastoPremuto(null), null);
});
