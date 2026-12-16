// #2376: Ctrl+Tab per uso recente, come Alt+Tab. L'ordine delle schede dalla davanti alla guardata meno di recente, e il
// giro tenendo Ctrl: un colpo alterna le ultime due, i colpi seguenti scorrono l'elenco, che resta fermo durante il giro.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const R = require('../../src/main/tabs/schedeRecenti.js');
require('../../src/shared/constants.js');
require('../../src/shared/preferences.js');

test('la preferenza: di serie per uso recente, si cambia a parole, e i valori strani tornano a quelli di serie', () => {
  const C = globalThis.SN_CONST;
  assert.deepEqual(C.ctrlTab(null), { modo: 'recenti', elencoMs: 200 });
  assert.deepEqual(C.ctrlTab({ modo: 'boh', elencoMs: 99999 }), { modo: 'recenti', elencoMs: 2000 });
  assert.deepEqual(C.ctrlTab({ modo: 'barra', elencoMs: '' }), { modo: 'barra', elencoMs: 200 });
  const P = globalThis.SN_PREF;
  assert.deepEqual(P.buildPreferencePartial('ctrl+tab', 'ordine della barra').partial, { ctrlTab: { modo: 'barra' } });
  assert.deepEqual(P.buildPreferencePartial('ctrl tab', 'uso recente').partial, { ctrlTab: { modo: 'recenti' } });
  assert.deepEqual(P.buildPreferencePartial('ctrl_tab', 'no').partial, { ctrlTab: { modo: 'spento' } });
  assert.deepEqual(P.buildPreferencePartial('ctrl_tab', 'sì').partial, { ctrlTab: { modo: 'recenti' } });
  assert.equal(P.buildPreferencePartial('ctrl_tab', 'boh'), null);
  assert.deepEqual(P.buildPreferencePartial('attesa elenco recenti', 'subito').partial, { ctrlTab: { elencoMs: 0 } });
  assert.deepEqual(P.buildPreferencePartial('attesa elenco recenti', '300 ms').partial, { ctrlTab: { elencoMs: 300 } });
  assert.match(P.buildPreferencePartial('attesa elenco recenti', '5000 ms').rifiuto, /da 0 a 2\.000 ms/);
});

const s = (id, activateSeq) => ({ id, activateSeq });

test('l\'ordine va dalla davanti alla guardata meno di recente; le mai guardate in coda, nell\'ordine della barra', () => {
  const schede = [s('a', 3), s('b', 0), s('c', 7), s('d', 5), s('e', 0)];
  assert.deepEqual(R.perUso(schede, 'a').map((t) => t.id), ['a', 'c', 'd', 'b', 'e']);
  assert.deepEqual(R.perUso(schede, 'c').map((t) => t.id), ['c', 'd', 'a', 'b', 'e']);
  assert.deepEqual(R.perUso([], 'x'), []);
  assert.deepEqual(R.perUso(null, 'x'), []);
});

test('un colpo porta alla usata subito prima; il colpo dopo, in un giro nuovo, torna a quella di partenza', () => {
  const g = R.giro();
  assert.equal(g.passo(['c', 'a', 'b'], 'dopo'), 'a');
  assert.equal(g.chiudi(), 'a');
  assert.equal(g.aperto, false);
  // Adesso davanti c'è A: l'ordine nuovo la mette prima di C.
  assert.equal(g.passo(['a', 'c', 'b'], 'dopo'), 'c');
  assert.equal(g.chiudi(), 'c');
});

test('tenendo Ctrl i colpi scorrono l\'elenco fermo, in tondo; Maiusc va al contrario', () => {
  const g = R.giro();
  assert.equal(g.passo(['c', 'a', 'b'], 'dopo'), 'a');
  assert.equal(g.colpi, 1);
  // Gli id dei colpi seguenti non contano: l'elenco è quello del primo colpo.
  assert.equal(g.passo(['zz'], 'dopo'), 'b');
  assert.equal(g.colpi, 2);
  assert.deepEqual(g.lista, ['c', 'a', 'b']);
  assert.equal(g.indice, 2);
  assert.equal(g.passo(null, 'dopo'), 'c');
  assert.equal(g.passo(null, 'prima'), 'b');
  assert.equal(g.chiudi(), 'b');
  // Il primo colpo con Maiusc parte dalla meno recente.
  assert.equal(g.passo(['c', 'a', 'b'], 'prima'), 'b');
  assert.equal(g.chiudi({ annulla: true }), null, 'Esc: si resta dov\'eri');
});

test('con meno di due schede non c\'è giro', () => {
  const g = R.giro();
  assert.equal(g.passo(['solo'], 'dopo'), null);
  assert.equal(g.passo([], 'dopo'), null);
  assert.equal(g.aperto, false);
  assert.equal(g.chiudi(), null);
});

test('una riga scelta col puntatore, e una scheda chiusa durante il giro', () => {
  const g = R.giro();
  g.passo(['a', 'b', 'c', 'd'], 'dopo');
  assert.equal(g.punta(3), 'd');
  assert.equal(g.punta(9), 'd', 'una riga che non c\'è non cambia la scelta');
  g.togli('b');
  assert.deepEqual(g.lista, ['a', 'c', 'd']);
  assert.equal(g.scelta, 'd', 'chiusa una prima della scelta, la scelta resta la stessa');
  g.togli('d');
  assert.equal(g.scelta, 'a', 'chiusa la scelta, passa alla seguente in tondo');
  g.togli('zz');
  assert.deepEqual(g.lista, ['a', 'c']);
  g.togli('c');
  assert.equal(g.aperto, false, 'resta una scheda sola: il giro finisce');
});
