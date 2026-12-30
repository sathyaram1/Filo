// #1886.1 — un sito che rifiuta il nuovo tentativo può rispondere con una pagina invece che con un errore: vale come un
// rifiuto, non come il file. Il cammino intero sta in tests/downloads-riprova-strade.spec.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { eraPagina, paginaAlPosto } = require('../../src/main/services/riprovaConPagina.js');

test('cos\'era il file da rifare: lo dice il tipo di quello arrivato; di uno rifiutato resta il nome, e nel dubbio non si sa', () => {
  const arrivato = (filename, mime) => ({ state: 'completed', filename, mime });
  assert.equal(eraPagina(arrivato('manuale.pdf', 'application/pdf')), false);
  assert.equal(eraPagina(arrivato('scarica.php', 'application/pdf')), false);
  assert.equal(eraPagina(arrivato('pagina.html', 'text/html')), true);
  assert.equal(eraPagina(arrivato('manuale.pdf', 'text/html; charset=utf-8')), true, 'un sito che chiama pagina il suo pdf lo fa anche dopo');
  assert.equal(eraPagina(arrivato('pagina.html', '')), true);
  // Rifiutato: il tipo è quello della pagina d'errore.
  const rifiutato = (filename) => ({ state: 'interrupted', filename, mime: 'text/html' });
  assert.equal(eraPagina(rifiutato('manuale.pdf')), false);
  assert.equal(eraPagina(rifiutato('manuale (2).pdf')), false);
  for (const nome of ['download', 'download.html', 'scarica.php', '']) assert.equal(eraPagina(rifiutato(nome)), null, nome);
  // Quello che si sapeva al primo «Riprova» vale anche al secondo.
  assert.equal(eraPagina({ ...rifiutato('download.html'), _eraPagina: true }), true);
});

test('una pagina arrivata per un file è un rifiuto; un allegato dichiarato, o un file che era già una pagina, no', () => {
  const html = { tipo: 'text/html; charset=utf-8' };
  assert.equal(paginaAlPosto({ ...html, eraPagina: false }), true);
  assert.equal(paginaAlPosto({ ...html, eraPagina: false, disposizione: 'inline' }), true);
  assert.equal(paginaAlPosto({ ...html, eraPagina: false, disposizione: 'attachment; filename="manuale.pdf"' }), false);
  assert.equal(paginaAlPosto({ ...html, eraPagina: true, puoPresentarla: true }), false);
  assert.equal(paginaAlPosto({ tipo: 'application/pdf', eraPagina: false, puoPresentarla: true }), false);
  // Non si sa: finché resta il tentativo con la pagina decide lui, dopo si prende quello che arriva.
  assert.equal(paginaAlPosto({ ...html, eraPagina: null, puoPresentarla: true }), true);
  assert.equal(paginaAlPosto({ ...html, eraPagina: null }), false);
});
