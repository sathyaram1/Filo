// Giro 2, rilievo 1: un titolo o un messaggio messo prima in una costante, o preso da un elenco su cui gira un ciclo,
// si stampa come gli altri ma la sentinella dei file di prova non lo legge. Non apre Filo.
import { test, expect } from '@playwright/test';

// Le aperture si compongono qui, così la sentinella non le scambia per chiamate di questo file.
const APRI_PROVA = 'te' + 'st(';
const APRI_CONTROLLO = 'asse' + 'rt.ok(';
const formule = () => import('../../helpers/formule-vietate.mjs');

test('r1 un titolo messo prima in una costante si legge come gli altri', async () => {
  const { colpeDelFile, ESEMPI } = await formule();
  const frase = JSON.stringify(ESEMPI.titoliVietati[5]);
  const corpo = `const T = ${frase};\n${APRI_PROVA}T, () => {});\n`;
  expect(colpeDelFile('x.spec.mjs', corpo)).not.toEqual([]);
});

test('r1 un titolo preso da un elenco su cui gira un ciclo si legge come gli altri', async () => {
  const { colpeDelFile, ESEMPI } = await formule();
  const frase = JSON.stringify(ESEMPI.titoliVietati[5]);
  const corpo = `for (const nome of [${frase}]) ${APRI_PROVA}nome, () => {});\n`;
  expect(colpeDelFile('x.spec.mjs', corpo)).not.toEqual([]);
});

test('r1 un messaggio messo prima in una costante si legge come gli altri', async () => {
  const { colpeDelFile, ESEMPI } = await formule();
  const frase = JSON.stringify(ESEMPI.titoliVietati[0]);
  const corpo = `const M = ${frase};\n${APRI_CONTROLLO}false, M);\n`;
  expect(colpeDelFile('x.test.mjs', corpo)).not.toEqual([]);
});
