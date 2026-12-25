// La sonda dei componenti chiusi (src/preload/ombre-chiuse.js) e la traduzione della pagina leggono le stesse regole da
// constants.js (#1290.6): una copia a mano fa dire «tradotta solo in parte» per qualcosa che la traduzione non tocca.
// Come si comportano insieme lo provano tests/translate-page.spec.mjs e tests/translate-page-aperture.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
require('../../src/shared/constants.js');
const { sorgenteSonda } = require('../../src/preload/ombre-chiuse.js');
const HTML = 'http://www.w3.org/1999/xhtml';

function elemento(tag, { testo = '', attrs = {}, figli = [], ns = HTML } = {}) {
  const el = {
    nodeType: 1, tagName: tag, namespaceURI: ns, parentElement: null, shadowRoot: null, textContent: testo,
    childNodes: testo ? [{ nodeType: 3, nodeValue: testo }] : [],
    getAttribute: (k) => (k in attrs ? attrs[k] : null), hasAttribute: (k) => k in attrs, figli,
  };
  for (const f of figli) f.parentElement = el;
  return el;
}
const tutti = (els) => els.flatMap((e) => [e, ...tutti(e.figli)]);

// Cosa risponde la sonda per un componente chiuso con dentro `els`.
function risposta(els) {
  const ascolti = {};
  class Element { attachShadow() { return { childNodes: [], querySelectorAll: () => tutti(els) }; } }
  class EventTarget { addEventListener(tipo, fn) { ascolti[tipo] = fn; } }
  class Event { stopImmediatePropagation() {} preventDefault() { this.si = true; } composedPath() { return [this.target]; } }
  const ctx = vm.createContext({ Element, EventTarget, Event });
  ctx.window = ctx;
  vm.runInContext(sorgenteSonda('x'), ctx);
  const ospite = new Element();
  ospite.attachShadow({ mode: 'closed' });
  const chiedi = (nome) => { const e = new Event(); e.target = ospite; ascolti[nome](e); return e.si === true; };
  return chiedi('x') ? 'vuoto' : chiedi('xt') ? 'testo' : chiedi('xr') ? 'incorporati' : null;
}

test('la sonda risponde con le regole della traduzione', () => {
  assert.equal(risposta([elemento('P', { testo: 'Some text' })]), 'testo');
  assert.equal(risposta([elemento('P', { testo: '3' })]), 'vuoto');
  assert.equal(risposta([elemento('note', { testo: 'Some text', ns: 'urn:altro' })]), 'vuoto');
  assert.equal(risposta([elemento('note', { ns: 'urn:altro', figli: [elemento('P', { testo: 'Some text' })] })]), 'vuoto');
  assert.equal(risposta([elemento('PRE', { attrs: { title: 'A label' } })]), 'testo');
  assert.equal(risposta([elemento('PRE', { attrs: { title: 'A label', translate: 'no' } })]), 'vuoto');
  assert.equal(risposta([elemento('DIV', { attrs: { translate: 'no' }, figli: [elemento('IFRAME')] })]), 'incorporati');
});

test('una regola nuova su dove la traduzione si ferma arriva alla sonda', () => {
  const vere = globalThis.SN_CONST;
  const els = () => [elemento('MARQUEE', { testo: 'Some text' })];
  assert.equal(risposta(els()), 'testo');
  function letturaTraduzione(el) { return el.tagName === 'MARQUEE' ? 'niente' : 'tutto'; }
  const regole = vere.TRADUZIONE_IN_PAGINA;
  globalThis.SN_CONST = { ...vere, TRADUZIONE_IN_PAGINA: {
    ...regole, funzioni: regole.funzioni.map((f) => (f.name === 'letturaTraduzione' ? letturaTraduzione : f)),
  } };
  try { assert.equal(risposta(els()), 'vuoto'); } finally { globalThis.SN_CONST = vere; }
});

test('sentinella: cosa è testo da tradurre e dove ci si ferma sta solo in constants.js', () => {
  for (const f of ['src/content/translatePage.js', 'src/content/riquadriDaTradurre.js', 'src/content/extractContext.js', 'src/preload/ombre-chiuse.js']) {
    const codice = readFileSync(join(ROOT, f), 'utf8').split('\n').filter((r) => !/^\s*\/\//.test(r)).join('\n');
    for (const copia of [/\\p\{L\}/, /namespaceURI/, /1999\/xhtml/, /notranslate/]) {
      assert.doesNotMatch(codice, copia, `${f}: chiedi a testoDaTradurre o letturaTraduzione di SN_CONST`);
    }
  }
});
