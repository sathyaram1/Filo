// #965.2: il testo cercato nel percorso non è un file, e la conferma di un file travestito vale per quel file soltanto.
// Le porte che lo usano (clic, scaricamento, riquadri) le prova tests/safebrowse-link-prima-del-clic.spec.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SB = require('../../src/main/services/safebrowse/index.js');
const { segnaliDi, eSegnaleDiFile } = require('../../src/main/services/safebrowse/engine.js');

const livello = (url, scaricamento = false) => {
  const v = SB.checkLink(url, '', scaricamento);
  return v ? v.level : 'safe';
};

test('una ricerca o un\'etichetta col nome di un file non è un file travestito', () => {
  for (const url of ['https://www.virustotal.com/gui/search/fattura.pdf.exe', 'https://esempio.com/search/fattura.pdf.exe',
    'https://esempio.com/tag/fattura.pdf.exe', 'https://esempio.com/it/cerca/foto.jpg.scr', 'https://forum.esempio.com/tags/fattura.pdf.exe']) {
    assert.equal(livello(url), 'safe', url);
    assert.equal(SB.checkSync(url).level, 'safe', `aperto: ${url}`);
  }
});

test('un link diretto al file travestito resta avvisato, e una ricerca che fa scendere un file anche', () => {
  for (const url of ['https://file.esempio.com/fattura.pdf.exe', 'https://esempio.com/allegati/2024/fattura.pdf.exe',
    'https://esempio.com/dl?file=fattura.pdf.exe']) assert.notEqual(livello(url), 'safe', url);
  assert.notEqual(livello('https://esempio.com/search/fattura.pdf.exe', true), 'safe');
});

test('due file travestiti dello stesso sito hanno segnali diversi; il sito non è un file', () => {
  const a = SB.checkLink('https://forum.esempio.com/allegati/fattura.pdf.exe');
  const b = SB.checkLink('https://forum.esempio.com/allegati/foto.jpg.scr');
  assert.deepEqual(segnaliDi(a), ['double_extension:fattura.pdf.exe']);
  assert.deepEqual(segnaliDi(b), ['double_extension:foto.jpg.scr']);
  assert.equal(a.scope, b.scope);
  assert.ok(segnaliDi(a).every(eSegnaleDiFile));
  assert.equal(eSegnaleDiFile('sito'), false);
  assert.equal(eSegnaleDiFile('broad_impersonation'), false);
  // Lo stesso nome, scritto con maiuscole o spazi in più, è lo stesso file.
  assert.deepEqual(segnaliDi(SB.checkLink('https://forum.esempio.com/x/Fattura.PDF.exe')), ['double_extension:fattura.pdf.exe']);
});
