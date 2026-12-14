// #746.1: la pulizia non toglie la porta di un rilievo da correggere passando per un caso omonimo in un altro
// raggruppamento, né per la voce di un elenco di supporto di una prova tutta rossa.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { togliCartella } from '../helpers/percorsi.mjs';
import { giroFinto, preparaFinto, provaFinta } from '../helpers/giroFinto.mjs';
import { casiSpenti, casiToltiNonMessi, controllaCasiDellaPulizia, rossiPersi, stessoCasoDopo } from '../../scripts/lib/prove-tolte.mjs';

const CARTELLA = 'tests/verifica/746';
const rossa = (casi) => ({ rossa: true, casi });

test('un caso si riconosce dal titolo completo: l\'omonimo in un altro raggruppamento è un altro caso', () => {
  const f = `${CARTELLA}/giro4-r1-r2-menu.spec.mjs`;
  const prima = rossa({ 'r1 il titolo': false, 'dal menu › r2 apre il pannello': false, 'dalla scorciatoia › r2 apre il pannello': false });
  const dopo = rossa({ 'dalla scorciatoia › r2 apre il pannello': false });
  assert.deepEqual(casiToltiNonMessi(f, prima, dopo, [1]), ['dal menu › r2 apre il pannello']);
  // Spento invece che tolto: lo stesso, il verde del gemello non copre il rosso dell'altro.
  assert.deepEqual(casiSpenti(prima, rossa({ 'dal menu › r2 apre il pannello': true, 'dalla scorciatoia › r2 apre il pannello': false })).spenti,
    ['dal menu › r2 apre il pannello']);
  assert.deepEqual(rossiPersi(prima.casi, dopo.casi), ['r1 il titolo', 'dal menu › r2 apre il pannello']);
});

test('un caso il cui raggruppamento è cambiato si ritrova dall\'ultimo livello solo se quel titolo è unico prima e dopo', () => {
  const trova = stessoCasoDopo({ 'gruppo › a': false, b: false }, { a: false, 'altro › b': false, 'terzo › b': true });
  assert.equal(trova('gruppo › a'), 'a');
  assert.equal(trova('b'), null, 'dopo ci sono due «b»: non si sa quale sia');
  assert.equal(stessoCasoDopo({ 'x › a': false, 'y › a': false }, { 'z › a': false })('x › a'), null);
});

test('la pulizia che toglie un caso rosso col suo raggruppamento, lasciando l\'omonimo dell\'altro, non si registra', () => {
  const file = `${CARTELLA}/giro4-r1-r2-menu.spec.mjs`;
  const tutti = [['', 'r1 il titolo', 'stato-1.txt'], ['dal menu', 'r2 apre il pannello', 'stato-2.txt'], ['dalla scorciatoia', 'r2 apre il pannello', 'stato-2.txt']];
  const t = giroFinto({ [file]: provaFinta(tutti), 'stato-1.txt': 'rotto\n', 'stato-2.txt': 'rotto\n' });
  const opz = { shaCritica: t.critica, root: t.dir, lancia: t.lancia, prepara: preparaFinto, log: () => {}, messi: [1] };
  try {
    t.scrivi(file, provaFinta([tutti[2]]));
    const e = controllaCasiDellaPulizia({ ...opz, sha: t.commit('pulizia: tolti r1 e il raggruppamento «dal menu»') });
    assert.equal(e.ferma, true, 'la porta «dal menu» di r2 era rossa ed è uscita');
    assert.match(e.testo, /«dal menu › r2 apre il pannello» era rosso ed è stato tolto/);
    t.scrivi(file, provaFinta(tutti.slice(1)));
    assert.deepEqual(controllaCasiDellaPulizia({ ...opz, sha: t.commit('pulizia: tolto solo r1') }), { ferma: false, testo: '' });
  } finally {
    togliCartella(t.dir);
  }
});

test('una prova tutta rossa prima e dopo si confronta caso per caso: una voce tolta dall\'elenco di supporto ferma la pulizia', () => {
  const r2 = `${CARTELLA}/giro4-r2-scorciatoie.spec.mjs`;
  const r1 = `${CARTELLA}/giro4-r1-titolo.spec.mjs`;
  const voci = [['', 'dal menu', 'stato-2.txt'], ['', 'dalla scorciatoia', 'stato-2.txt']];
  const t = giroFinto({
    [r2]: provaFinta([], 'voci.json'), [r1]: provaFinta([['', 'il titolo', 'stato-1.txt']]),
    [`${CARTELLA}/voci.json`]: JSON.stringify(voci), 'stato-1.txt': 'rotto\n', 'stato-2.txt': 'rotto\n',
  });
  const opz = { shaCritica: t.critica, root: t.dir, lancia: t.lancia, prepara: preparaFinto, log: () => {}, messi: [1] };
  try {
    t.g('rm', '-q', r1);
    t.scrivi(`${CARTELLA}/voci.json`, JSON.stringify([voci[1]]));
    const e = controllaCasiDellaPulizia({ ...opz, sha: t.commit('pulizia: la prova di r1 e la voce «dal menu»') });
    assert.equal(e.ferma, true, 'la prova di r2 resta tutta rossa, ma ha perso un caso rosso');
    assert.match(e.testo, /giro4-r2-scorciatoie\.spec\.mjs \(usa voci\.json\): «dal menu» era rosso ed è stato tolto/);
  } finally {
    togliCartella(t.dir);
  }
});

test('una prova tutta rossa con gli stessi casi prima e dopo la pulizia passa', () => {
  const r2 = `${CARTELLA}/giro4-r2-scorciatoie.spec.mjs`;
  const r1 = `${CARTELLA}/giro4-r1-titolo.spec.mjs`;
  const voci = [['', 'dal menu', 'stato-2.txt'], ['', 'dalla scorciatoia', 'stato-2.txt']];
  const t = giroFinto({
    [r2]: provaFinta([], 'voci.json'), [r1]: provaFinta([['', 'il titolo', 'stato-1.txt']]),
    [`${CARTELLA}/voci.json`]: JSON.stringify(voci), 'stato-1.txt': 'rotto\n', 'stato-2.txt': 'rotto\n',
  });
  try {
    t.g('rm', '-q', r1);
    t.scrivi(`${CARTELLA}/voci.json`, `${JSON.stringify(voci, null, 2)}\n`);
    const sha = t.commit('pulizia: la prova di r1, e l\'elenco solo riformattato');
    const e = controllaCasiDellaPulizia({ shaCritica: t.critica, sha, root: t.dir, lancia: t.lancia, prepara: preparaFinto, log: () => {}, messi: [1] });
    assert.deepEqual(e, { ferma: false, testo: '' });
    assert.deepEqual(t.visti, [r2, r2], 'rilanciata dopo la pulizia e com\'era alla critica');
  } finally {
    togliCartella(t.dir);
  }
});

test('la pulizia confronta caso per caso ogni prova che ha toccato, non solo quelle con un verde', () => {
  const sorgente = readFileSync(resolve(import.meta.dirname, '..', '..', 'scripts', 'lib', 'prove-tolte.mjs'), 'utf8');
  assert.doesNotMatch(sorgente, /conUnVerde/);
});
