// #1714 (#434.1, #456) — il menu di riserva: accanto a «Copia URL immagine» la voce del collegamento si chiama «Copia URL
// link»; su un collegamento da solo resta «Copia URL». Un'immagine scritta nella pagina (data:image/) ha la sua copia.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require('../../src/shared/i18n.js');

const caricaOriginale = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return { BrowserWindow: { getAllWindows: () => [] }, clipboard: {} };
  return caricaOriginale.call(this, request, parent, isMain);
};
const { voci } = require('../../src/main/menuDiRiserva.js');
Module._load = caricaOriginale;

const wc = { navigationHistory: { canGoBack: () => false, canGoForward: () => false } };
const etichette = (params) => voci({ editFlags: {}, ...params }, wc, true).filter((v) => v.label).map((v) => v.label);
const PX = 'data:image/png;base64,iVBORw0KGgo=';

test('su un\'immagine dentro un collegamento le due copie dicono quale indirizzo copiano', () => {
  const l = etichette({ linkURL: 'https://sito.test/a', mediaType: 'image', srcURL: 'https://sito.test/foto.png' });
  assert.ok(l.includes('Copia URL link'), l.join(' | '));
  assert.ok(l.includes('Copia URL immagine'), l.join(' | '));
  assert.ok(!l.includes('Copia URL'), l.join(' | '));
});

test('su un collegamento da solo la voce resta «Copia URL»', () => {
  const l = etichette({ linkURL: 'https://sito.test/a' });
  assert.ok(l.includes('Copia URL'), l.join(' | '));
  assert.ok(!l.includes('Copia URL link'), l.join(' | '));
});

test('un\'immagine scritta nella pagina ha «Copia URL immagine»; javascript: e blob: no', () => {
  assert.ok(etichette({ mediaType: 'image', srcURL: PX }).includes('Copia URL immagine'));
  assert.ok(!etichette({ mediaType: 'image', srcURL: 'blob:https://sito.test/1' }).includes('Copia URL immagine'));
  assert.ok(!etichette({ mediaType: 'image', srcURL: 'javascript:void(0)' }).includes('Copia URL immagine'));
});

test('il gestore di «Salva link per dopo» rifiuta ciò che non è un indirizzo e non tocca la lista', async () => {
  const salvate = [];
  globalThis.SN_SAVED_PAGES = { save: async (p) => { salvate.push(p.url); return { id: 'x', url: p.url }; } };
  const registro = new Map();
  const ModuleLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === '../miniature') return { dallaScheda: async () => null };
    if (request === '../impostazioniPerOrigine') return { isFilo: () => false };
    if (request === './origine') return { daUnSito: () => true };
    return ModuleLoad.call(this, request, parent, isMain);
  };
  try {
    require('../../src/main/services/handlers/pages.js')((t, fn) => registro.set(t, fn), { MSG: { SAVE_LINK: 'save_link' } });
  } finally { Module._load = ModuleLoad; }
  const salva = registro.get('save_link');
  for (const url of ['javascript:alert(1)', 'testo qualunque', 'blob:https://sito.test/1', '']) {
    assert.deepEqual(await salva({ url, title: 't' }, {}, 'https://sito.test'), { ok: false, error: 'not_an_address' }, url);
  }
  assert.deepEqual(salvate, []);
  const ok = await salva({ url: 'https://sito.test/articolo', title: 't' }, {}, 'https://sito.test');
  assert.equal(ok.ok, true);
  assert.deepEqual(salvate, ['https://sito.test/articolo']);
});
