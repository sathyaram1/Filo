// #965.2: il testo cercato nel percorso non è un file, e la conferma di un file travestito vale per quel file soltanto,
// né quella del sito lo copre. Le porte vere (clic, scaricamento): tests/safebrowse-link-prima-del-clic.spec.mjs.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SB = require('../../src/main/services/safebrowse/index.js');
const { segnaliDi, eTravestito, eDiFile, SEGNALI_DI_FILE, SOLO_SITO } = require('../../src/main/services/safebrowse/engine.js');
const { installSafebrowse } = require('../../src/main/tabs/tabSafebrowse.js');

globalThis.SN_SAFEBROWSE = SB;

beforeEach(() => {
  for (const c of Object.values(SB._caches)) c.m.clear();
  SB.setProviders({ gsb: null, gsbPeek: null, rdap: null, ct: null, llm: null, sandbox: null, destinazione: null });
  SB.impostaFidati([]);
});

const livello = (url, scaricamento = false) => {
  const v = SB.checkLink(url, '', scaricamento);
  return v ? v.level : 'safe';
};

// Una scheda finta col mixin vero, come in safebrowseSegnaliPrecisi.test.mjs.
function scheda() {
  class Schede {}
  installSafebrowse(Schede);
  const s = new Schede();
  s.activeId = 1;
  s.layout = () => {};
  const fidati = [];
  s._sbFidati = (k) => { fidati.push(k); SB.impostaFidati(fidati); };
  s._dropTab = () => {};
  const pagina = { url: 'https://forum-esempio.it/discussione' };
  const wc = { getURL: () => pagina.url, isDestroyed: () => false, on() {}, once() {} };
  const tab = { id: 1, isInternal: false, view: { webContents: wc } };
  s.tabs = [tab];
  return { s, tab, pagina };
}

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
  assert.ok(segnaliDi(a).every(eTravestito));
  assert.equal(eTravestito('sito'), false);
  assert.equal(eTravestito('broad_impersonation'), false);
  // Lo stesso nome, scritto con maiuscole diverse, è lo stesso file.
  assert.deepEqual(segnaliDi(SB.checkLink('https://forum.esempio.com/x/Fattura.PDF.exe')), ['double_extension:fattura.pdf.exe']);
});

test('«Continua» su un file travestito vale per quel file: un altro dello stesso sito avvisa ancora, lo stesso no', () => {
  const { s, tab } = scheda();
  const primo = 'https://forum-esempio.it/allegati/fattura.pdf.exe';
  let aperti = 0;
  assert.equal(s._sbPrimaDelClic(tab, primo, (segna) => { segna(tab); aperti++; }, { daFilo: true }), true);
  s._sbScelta(tab, 'continua');
  assert.equal(aperti, 1);
  assert.equal(tab.sbAvviso, null);
  assert.equal(s._sbVerdettoLink(tab, primo, 'fattura.pdf.exe', true), null, 'lo stesso file scende senza un secondo avviso');
  assert.equal(s._sbPrimaDelClic(tab, 'https://forum-esempio.it/allegati/foto.jpg.scr', () => {}, { daFilo: true }), true);
  assert.equal(tab.sbAvviso.level, 'sospetto');
  // Come una posta via web: l'allegato della mail dopo, con un altro nome, arriva dallo stesso indirizzo di servizio.
  assert.ok(s._sbVerdettoLink(tab, 'https://forum-esempio.it/allegato?id=9', 'ricevuta.jpg.scr', true));
});

// L'avviso a schermo di un solo file chiuso con «Continua»: quello che la scheda ricorda del sito.
function chiusoSulFile(segnale) {
  const { s, tab } = scheda();
  const url = 'https://forum-esempio.it/';
  tab.sbAvviso = { url, level: 'sospetto', diPagina: true, segnali: [segnale], message: null };
  s.safebrowseDismiss(tab.id, url);
  return tab.sbDismissed.get(SB.scopeOf(url));
}

test('«Continua» sul file partito da solo tace quel file, non il sito', () => {
  const chiusi = chiusoSulFile('auto_download:setup.exe');
  assert.ok(chiusi.has('auto_download:setup.exe'));
  assert.equal(chiusi.has(SOLO_SITO), false);
});

test('quali segnali sono di un file lo dice un elenco solo: un segnale di file nuovo non fa tacere il sito al «Continua»', () => {
  for (const k of SEGNALI_DI_FILE) assert.equal(eDiFile(`${k}:fattura.pdf.exe`), true, k);
  assert.equal(eDiFile(SOLO_SITO), false);
  assert.equal(eDiFile('broad_impersonation'), false);
  SEGNALI_DI_FILE.push('file_nuovo');
  try {
    assert.equal(chiusoSulFile('file_nuovo:setup.exe').has(SOLO_SITO), false);
  } finally { SEGNALI_DI_FILE.pop(); }
  // Un avviso che parla anche del sito, chiuso, lo tace.
  assert.equal(chiusoSulFile('broad_impersonation').has(SOLO_SITO), true);
});

test('la conferma data al sito intero non copre i suoi file travestiti', () => {
  const { s, tab } = scheda();
  s.safebrowseDismiss(tab.id, 'https://forum-esempio.it/');
  assert.ok(s._sbVerdettoLink(tab, 'https://forum-esempio.it/allegati/fattura.pdf.exe'));
  assert.equal(s._sbApplyState(tab, SB.evaluate('https://forum-esempio.it/', { downloadName: 'fattura.pdf.exe' })).level, 'sospetto');
});
