// #1449.1 — se una correzione di «Valuta» è nel testo lo dice il testo: annullata, rifatta, corretta a mano, spostata.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const P = createRequire(import.meta.url)('../../src/shared/pezzoNelTesto.js');

// Lo stato dopo ogni testo di `passi`; `clic` in testa scrive la correzione come fa il bottone.
function segui(c, testo, ...passi) {
  let s = P.nasce(c, testo);
  const visti = [];
  for (const p of passi) {
    if (p === 'clic') {
      const { start, end } = P.cerca(s.testo, c.prima, s.posto.start);
      s = P.messa(c, s.testo.slice(0, start) + c.dopo + s.testo.slice(end), start, true);
    } else s = P.aggiorna(c, s, p);
    visti.push(s.scritta);
  }
  return { visti, s };
}

test('scritta, annullata con Ctrl+Z e rifatta', () => {
  const c = { prima: 'i mei amici', dopo: 'i miei amici' };
  const T = 'Vado con i mei amici.';
  assert.deepEqual(segui(c, T, 'clic', T, 'Vado con i miei amici.', T).visti, [true, false, true, false]);
});

test('corretta a mano conta come scritta, corretta in altro modo no', () => {
  const c = { prima: 'i mei amici', dopo: 'i miei amici' };
  assert.deepEqual(segui(c, 'Vado con i mei amici.', 'Vado con i miei amici.').visti, [true]);
  assert.deepEqual(segui(c, 'Vado con i mei amici.', 'Vado con gli amici.').visti, [false]);
  assert.deepEqual(segui(c, 'Vado con i mei amici.', 'clic', 'Vado con gli amici.').visti, [true, false]);
});

test('scritta a mano una lettera per volta', () => {
  const c = { prima: 'mei', dopo: 'miei' };
  assert.deepEqual(segui(c, 'i mei amici', 'i mi amici', 'i mie amici', 'i miei amici').visti, [false, false, true]);
});

test('la correzione contiene il pezzo di prima, o ne è un pezzo', () => {
  const lunga = { prima: 'andato', dopo: 'proprio andato' };
  assert.deepEqual(segui(lunga, 'Sono andato via.', 'clic', 'Sono andato via.', 'Sono proprio andato via.').visti, [true, false, true]);
  const corta = { prima: 'proprio andato', dopo: 'andato' };
  assert.deepEqual(segui(corta, 'Sono proprio andato via.', 'clic', 'Sono proprio andato via.').visti, [true, false]);
});

test('una correzione dei soli segni: l’apostrofo curvo non vale quello dritto', () => {
  const c = { prima: 'l\'acqua', dopo: 'l’acqua' };
  assert.deepEqual(segui(c, 'Bevo l\'acqua fresca', 'clic', 'Bevo l\'acqua fresca').visti, [true, false]);
});

test('due pezzi uguali: si segue il proprio, anche se si scrive altrove', () => {
  const c = { prima: 'erore', dopo: 'errore' };
  let s = P.nasce(c, 'erore uno, erore due', 11);
  s = P.aggiorna(c, s, 'errore uno, erore due');
  assert.equal(s.scritta, false, 'corretto l’altro, non questo');
  assert.equal(s.posto.start, 12);
  s = P.aggiorna(c, s, 'Ecco: errore uno, errore due');
  assert.equal(s.scritta, true);
});

test('una correzione che toglie: il pezzo tolto c’è o non c’è', () => {
  const c = { prima: 'molto ', dopo: '' };
  const { visti, s } = segui(c, 'è molto molto bello', 'clic', 'è molto molto bello', 'è molto bello');
  assert.deepEqual(visti.slice(0, 2), [true, false]);
  assert.ok(s.posto);
  assert.deepEqual(segui({ prima: ' proprio', dopo: '' }, 'sono proprio andato', 'clic', 'sono già andato', 'sono proprio andato').visti, [true, true, false],
    'scriverci accanto non la annulla, rimettere il pezzo sì');
});

test('il pezzo che il campo non aveva si ritrova quando compare', () => {
  const c = { prima: 'mei', dopo: 'miei' };
  const s = P.nasce(c, 'niente qui');
  assert.equal(s.posto, null);
  assert.deepEqual(P.aggiorna(c, s, 'i mei').posto, { start: 2, end: 5 });
});

test('il posto fra due pezzi, e un campo vuoto', () => {
  assert.equal(P.postoFra('a b a b', 'a', ' b', 5), 5);
  assert.equal(P.postoFra('altro', 'a', 'b', 0), -1);
  assert.equal(P.postoFra('', '', '', 0), 0);
});

test('una correzione su più righe si divide per riga solo se le righe si corrispondono', () => {
  const d = P.perRiga({ prima: 'Uno\n\nDue\nTre', dopo: 'Uno!\nDue\nTre!', perche: 'x' });
  assert.deepEqual(d, [{ prima: 'Uno', dopo: 'Uno!', perche: 'x' }, { prima: 'Tre', dopo: 'Tre!', perche: 'x' }]);
  const unita = { prima: 'Uno\nDue', dopo: 'Uno e due' };
  assert.deepEqual(P.perRiga(unita), [unita]);
});
