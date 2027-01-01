// #2502.1 r1: una costante ricavata con una piccola funzione sulla sua riga non arriva a chi la legge.
import { test, expect } from '@playwright/test';
import { proveDelCambio } from '../../../scripts/lib/mappaProve.mjs';

const FONTE = [
  '(function (global) {',
  "  const VOCI = [{ id: 'a' }, { id: 'b' }];",
  '  const ID_VOCI = VOCI.map((v) => v.id);',
  '  const TETTO = 3;',
  '  global.SN_ELENCO = { ID_VOCI, TETTO };',
  '})(globalThis);',
].join('\n');
const LETTORE = [
  "require('./elenco.js');",
  'function nota(v) {',
  '  return globalThis.SN_ELENCO.ID_VOCI.includes(v);',
  '}',
  'function entra(n) {',
  '  return n < globalThis.SN_ELENCO.TETTO;',
  '}',
  'module.exports = { nota, entra };',
].join('\n');
const SORGENTI = { 'src/shared/elenco.js': FONTE, 'src/shared/lettore.js': LETTORE };
const tante = [...Array(300)].map((_, i) => ({ spec: `tests/altra-${i}.spec.mjs`, ms: 1 }));
const MAPPA = {
  prove: [{ spec: 'tests/lettore.spec.mjs', ms: 1 }, ...tante],
  insiemi: [[0], [0, ...tante.map((_, i) => i + 1)]],
  file: {
    'src/shared/elenco.js': { carico: 1, funzioni: [[1, 6, 1], [3, 3, 1]] },
    'src/shared/lettore.js': { carico: 1, funzioni: [[1, 8, 1], [2, 4, 0], [5, 7, 0]] },
  },
};
const livello = (riga) => proveDelCambio(MAPPA, new Map([['src/shared/elenco.js', [riga]]]), { sorgente: (rel) => SORGENTI[rel] ?? null })
  .prove.find((p) => p.spec === 'tests/lettore.spec.mjs')?.livello;

test('r1 una costante semplice sceglie la prova di chi la legge in un altro file', () => {
  expect(livello(4)).toBe('funzione');
});

test('r1 anche una costante ricavata con una funzione sulla sua riga, e la tabella da cui nasce', () => {
  expect(livello(3)).toBe('funzione');
  expect(livello(2)).toBe('funzione');
});
