// Una cosa trascinata e tenuta sopra un'altra scheda la apre (#1873); un collegamento no, e nemmeno un evento finto
// della pagina. Il gesto vero nella fila delle schede lo prova tests/filo-attesa-nodi-gomitolo.spec.mjs.

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

class Element {
  constructor({ id = null, active = false, parent = null } = {}) {
    this.dataset = id ? { id } : {};
    this.parent = parent;
    this.classList = { contains: (c) => c === 'active' && active };
    this.isTab = !!id;
  }
  closest(sel) {
    assert.equal(sel, '.tab[data-id]');
    for (let n = this; n; n = n.parent) if (n.isTab) return n;
    return null;
  }
}
globalThis.Element = Element;
const require = createRequire(import.meta.url);
require('../../src/renderer/scheda-sotto.js');
const { ascolta, schedaSotto } = globalThis.SN_SCHEDA_SOTTO;

function fila() {
  const schede = new Element();
  const davanti = new Element({ id: 'a', active: true, parent: schede });
  const altra = new Element({ id: 'b', parent: schede });
  const titolo = new Element({ parent: altra });
  const fuori = new Element({ id: 'z' });
  schede.contains = (n) => { for (let x = n; x; x = x.parent) if (x === schede) return true; return false; };
  return { schede, davanti, altra, titolo, fuori };
}
const ev = (target, types = ['application/x-filo-riferimento'], isTrusted = true) =>
  ({ target, isTrusted, dataTransfer: { types } });

function documento() {
  const ascoltatori = {};
  return {
    addEventListener: (tipo, fn) => { (ascoltatori[tipo] ||= []).push(fn); },
    manda: (tipo, e) => (ascoltatori[tipo] || []).forEach((fn) => fn(e)),
  };
}

test('la scheda sotto: un\'altra della fila, anche dal suo titolo; non quella davanti, non fuori, non un collegamento', () => {
  const f = fila();
  assert.equal(schedaSotto(ev(f.altra), f.schede), f.altra);
  assert.equal(schedaSotto(ev(f.titolo), f.schede), f.altra);
  assert.equal(schedaSotto(ev(f.davanti), f.schede), null);
  assert.equal(schedaSotto(ev(f.fuori), f.schede), null);
  assert.equal(schedaSotto(ev(f.altra, ['text/uri-list', 'text/plain']), f.schede), null);
  assert.equal(schedaSotto({ target: {}, dataTransfer: null }, f.schede), null);
});

test('tenuta sopra per l\'attesa la apre una volta sola; passarci sopra di corsa no', (t) => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  t.after(() => mock.timers.reset());
  const f = fila();
  const doc = documento();
  const aperte = [];
  ascolta(doc, { schede: f.schede, apri: (id) => aperte.push(id), attesa: 450 });

  doc.manda('dragenter', ev(f.altra));
  mock.timers.tick(200);
  doc.manda('dragover', ev(f.altra));
  doc.manda('dragover', ev(f.davanti));
  mock.timers.tick(200);
  doc.manda('dragover', ev(f.altra));
  assert.deepEqual(aperte, [], 'uscito e rientrato: l\'attesa riparte');

  for (let i = 0; i < 5; i++) { mock.timers.tick(100); doc.manda('dragover', ev(f.altra)); }
  assert.deepEqual(aperte, ['b']);
});

test('fermo senza eventi, rilasciato o finto: l\'attesa non si accumula', (t) => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  t.after(() => mock.timers.reset());
  const f = fila();
  const doc = documento();
  const aperte = [];
  ascolta(doc, { schede: f.schede, apri: (id) => aperte.push(id), attesa: 450 });

  doc.manda('dragover', ev(f.altra));
  mock.timers.tick(1000);
  doc.manda('dragover', ev(f.altra));
  assert.deepEqual(aperte, [], 'il silenzio vuol dire che il puntatore era uscito');

  doc.manda('drop', {});
  mock.timers.tick(250);
  doc.manda('dragover', ev(f.altra));
  mock.timers.tick(250);
  doc.manda('dragend', {});
  doc.manda('dragover', ev(f.altra));
  assert.deepEqual(aperte, []);

  for (let i = 0; i < 8; i++) { mock.timers.tick(100); doc.manda('dragover', ev(f.altra, undefined, false)); }
  assert.deepEqual(aperte, [], 'un evento scritto da una pagina non apre schede');
});
