// Giro 1, rilievo 2: la sentinella dei file di prova legge solo gli argomenti scritti per intero come testo fisso;
// quello che è composto con una variabile, o esce come errore lanciato, si stampa lo stesso. Non apre Filo.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
// Le aperture si compongono qui, così la sentinella non le scambia per chiamate di questo file.
const APRI_PROVA = 'te' + 'st(';
const APRI_CONTROLLO = 'asse' + 'rt.ok(';
const formule = () => import('../../helpers/formule-vietate.mjs');

test('r2 un titolo composto con una variabile si legge come gli altri', async () => {
  const { colpeDelFile, ESEMPI } = await formule();
  const frase = JSON.stringify(ESEMPI.titoliVietati[5]);
  const corpo = `const s = 'x';\n${APRI_PROVA}${frase} + s, () => {});\n`;
  expect(colpeDelFile('x.test.mjs', corpo)).not.toEqual([]);
});

test('r2 un messaggio composto con una variabile si legge come gli altri', async () => {
  const { colpeDelFile, ESEMPI } = await formule();
  const frase = JSON.stringify(ESEMPI.titoliVietati[0]);
  const corpo = `const s = 'x';\n${APRI_CONTROLLO}false, ${frase} + s);\n`;
  expect(colpeDelFile('x.test.mjs', corpo)).not.toEqual([]);
});

test('r2 un errore lanciato in una prova si legge come i messaggi dei controlli', async () => {
  const { colpeDelFile, ESEMPI } = await formule();
  const frase = JSON.stringify(ESEMPI.titoliVietati[0]);
  const corpo = `throw new Error(${frase});\n`;
  expect(colpeDelFile('x.test.mjs', corpo)).not.toEqual([]);
});

test('r2 il controllo sui testi di chi verifica, quando scatta, non stampa le espressioni che cerca', () => {
  const src = readFileSync(join(ROOT, 'tests/unit/testiDiRuolo.test.mjs'), 'utf8');
  const da = src.indexOf('passa le spie del ruolo');
  expect(da).toBeGreaterThan(0);
  const blocco = src.slice(da, src.indexOf('\n});', da));
  // prova riparata: prendeva per spia ogni inserto del messaggio, anche il numero della spia, che non dice niente.
  const inserti = [...blocco.matchAll(/\$\{\s*([^}]+?)\s*\}/g)].map((m) => m[1]).filter((x) => /\bspi[ae]\b(?!\s*\.\s*length)/.test(x) && !/^i\s*\+\s*1$/.test(x));
  expect(inserti).toEqual([]);
});
