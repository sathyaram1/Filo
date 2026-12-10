// Quale gesto fa dell'utente uno scorrimento: una regola sola per il menu del tasto destro e per l'attività della
// scheda (#2798.1). Il menu nella pagina vera lo prova tests/menu-scorrimento-di-filo.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/content/gestoDiScorrimento.js');
const S = globalThis.SN_SCORRIMENTO_DA_GESTO;
const leggi = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

function orologio(t0 = 1_000_000) {
  let t = t0;
  return { ora: () => t, avanti: (ms) => { t += ms; } };
}

// Un elemento finto: il figlio sta dentro il padre; senza barra se non scorre.
function el(padre = null, { scorre = false } = {}) {
  return {
    nodeType: 1, tagName: 'DIV', parentNode: padre, ownerDocument: null,
    clientWidth: 100, clientHeight: 100, clientLeft: 0, clientTop: 0,
    scrollWidth: 100, scrollHeight: scorre ? 400 : 100,
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
  };
}
const evento = (type, target, extra = {}) => ({ type, target, isTrusted: true, button: 0, buttons: 0, clientX: 50, clientY: 50, composedPath: () => [target], ...extra });

test('la rotella e il dito contano solo per il contenitore dove cadono', () => {
  const c = orologio();
  const g = S.crea(c.ora);
  const chat = el(null, { scorre: true });
  const messaggio = el(chat);
  const menu = el(null);
  g.suEvento(evento('wheel', menu));
  assert.equal(g.daGesto(chat), false, 'la rotella sul menu non ha fatto scorrere la chat');
  g.suEvento(evento('touchmove', messaggio));
  assert.equal(g.daGesto(chat), true, 'il dito nella chat la scorre');
  assert.equal(g.daGesto(null), true, 'e conta per la pagina intera');
});

test('premere una voce non è un gesto di scorrimento; la barra e il tasto centrale sì', () => {
  const c = orologio();
  const g = S.crea(c.ora);
  const chat = el(null, { scorre: true });
  const voce = el(chat);
  g.suEvento(evento('mousedown', voce));
  g.suEvento(evento('mousedown', voce, { button: 2 }));
  assert.equal(g.daGesto(chat), false);
  g.suEvento(evento('mousedown', chat, { clientX: 105 }));
  assert.equal(g.daGesto(chat), true, 'la pressione sulla barra della chat');
  const g2 = S.crea(c.ora);
  g2.suEvento(evento('mousedown', voce, { button: 1 }));
  assert.equal(g2.daGesto(chat), true, 'il tasto centrale fa scorrere da sé');
});

test('un evento lanciato da uno script non è un gesto', () => {
  const g = S.crea(orologio().ora);
  g.suEvento({ ...evento('wheel', null), isTrusted: false });
  assert.equal(g.daGesto(null), false);
});

test('i tasti che scorrono contano, quelli fermati da un menu o scritti in un campo no', () => {
  const g = S.crea(orologio().ora);
  g.suEvento(evento('keydown', el(), { key: 'a' }));
  g.suEvento(evento('keydown', el(), { key: 'ArrowDown', defaultPrevented: true }));
  g.suEvento(evento('keydown', { ...el(), tagName: 'TEXTAREA' }, { key: 'PageDown' }));
  assert.equal(g.daGesto(null), false);
  g.suEvento(evento('keydown', el(), { key: 'PageDown' }));
  assert.equal(g.daGesto(el(null, { scorre: true })), true, 'un tasto scorre dove sta il fuoco');
});

test('conta solo un gesto dopo l\'istante dato e da al più un secondo', () => {
  const c = orologio();
  const g = S.crea(c.ora);
  g.suEvento(evento('wheel', null));
  assert.equal(g.daGesto(null, c.ora()), false, 'il gesto di prima del menu non conta');
  c.avanti(S.VALE_MS);
  assert.equal(g.daGesto(null), true);
  c.avanti(1);
  assert.equal(g.daGesto(null), false);
});

// L'attività della scheda non chiede allo scorrimento: la dice il gesto che lo precede (src/preload/presenza.js, #1727.1).
test('il menu chiede alla regola, caricata prima di lui; l\'attività della scheda no', () => {
  assert.match(leggi('src/content/menu.js'), /SN_SCORRIMENTO_DA_GESTO/);
  assert.doesNotMatch(leggi('src/content/menu.js'), /global\.addEventListener\('wheel'/);
  assert.doesNotMatch(leggi('src/content/content.js'), /SN_SCORRIMENTO_DA_GESTO/);
  for (const p of ['src/preload/page-preload.js', 'src/preload/riquadri-preload.js', 'src/preload/internal-preload.js', 'src/pages/menu/menu.html']) {
    const s = leggi(p);
    const i = s.indexOf('gestoDiScorrimento.js');
    assert.ok(i >= 0, `${p} carica la regola`);
    assert.ok(i < s.search(/content\/menu\.js|CONTENT(_DIR)?, 'menu\.js'/), `${p}: prima di menu.js`);
  }
});
