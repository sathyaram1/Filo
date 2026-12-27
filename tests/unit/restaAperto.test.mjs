// #4245: dove la verifica è una sola, un difetto già trovato e lasciato aperto arriverebbe su main con la sua prova tolta dal ramo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { togliCartella } from '../helpers/percorsi.mjs';
import { giroFinto, preparaFinto, provaFinta } from '../helpers/giroFinto.mjs';
import { cosaRestaAperto } from '../../scripts/lib/resta-aperto.mjs';

const CARTELLA = 'tests/verifica/4245';
const R1 = `${CARTELLA}/giro1-r1-titolo.spec.mjs`;
const giro = () => giroFinto({ [R1]: provaFinta([['', 'r1 il titolo vuoto si salva', 'titolo.txt']]), 'titolo.txt': 'rotto\n' });
const aperto = (t, extra = {}) => cosaRestaAperto({
  cartella: CARTELLA, base: t.critica, root: t.dir, opzioni: { lancia: t.lancia, prepara: preparaFinto, log: () => {} }, ...extra,
});

test('una prova rimasta rossa, un rilievo spiegato in un commit vuoto e una prova riparata chiedono un\'altra verifica; un rilievo corretto no', () => {
  const casi = [
    [(t) => { t.scrivi('titolo.txt', 'salvato\n'); t.commit('corretto'); }, /^$/],
    [(t) => { t.scrivi('altro.txt', 'x\n'); t.commit('non lo corregge'); }, /ancora rossa \(.*giro1-r1-titolo/],
    [(t) => { t.scrivi('titolo.txt', 'salvato\n'); t.commit('corretto'); t.commit('r2: resta com\'è perché è voluto'); }, /spiegato invece che corretto/],
    [(t) => { t.scrivi('titolo.txt', 'salvato\n'); t.scrivi(R1, `// prova riparata: cercava il titolo sbagliato\n${provaFinta([['', 'r1 il titolo vuoto si salva', 'titolo.txt']])}`); t.commit('corretto'); }, /stata riparata/],
  ];
  for (const [corregge, atteso] of casi) {
    const t = giro();
    try {
      corregge(t);
      assert.match(aperto(t), atteso);
    } finally { togliCartella(t.dir); }
  }
});

test('se un\'altra verifica c\'è comunque le prove non si rilanciano; se non si possono rilanciare vale come aperto', () => {
  const t = giro();
  try {
    t.scrivi('altro.txt', 'x\n'); t.commit('non lo corregge');
    assert.equal(aperto(t, { rilancia: false }), '');
    assert.deepEqual(t.visti, []);
    assert.match(aperto(t, { opzioni: { prepara: () => ({ ok: false, motivo: 'manca lo schermo' }) } }), /non si sono potute rilanciare \(manca lo schermo\)/);
  } finally { togliCartella(t.dir); }
});
